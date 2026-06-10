import { CpModel, CpSolver, LinearExpr } from "or-tools-wasm/cp-sat";
import { setupMinutes } from "../domain/changeovers.js";
import type { BoolVar, IntervalVar, IntVar } from "or-tools-wasm/cp-sat";
import type { NormalizedScheduleInput, Operation, Resource, ScheduledOperation } from "../domain/scheduleTypes.js";

type OperationVar = {
  operation: Operation;
  start: IntVar;
  end: IntVar;
  placements: PlacementVar[];
};

type PlacementVar = {
  resource: Resource;
  presence: BoolVar;
  interval: IntervalVar;
};

export async function solveWithCpSat(input: NormalizedScheduleInput): Promise<ScheduledOperation[] | null> {
  const model = new CpModel();
  const operations = input.products.flatMap((product) => product.route);
  const operationVars: OperationVar[] = operations.map((operation) => ({
    operation,
    start: model.newIntVar(input.horizon.start, input.horizon.end, `${operationId(operation)}_start`),
    end: model.newIntVar(input.horizon.start, input.horizon.end, `${operationId(operation)}_end`),
    placements: [],
  }));
  const assignedByOperationResource = new Map<string, BoolVar>();
  const placementsByResource = new Map<string, PlacementVar[]>(input.resources.map((resource) => [resource.id, []]));

  for (const operationVar of operationVars) {
    addPlacementChoices(model, input, operationVar, placementsByResource, assignedByOperationResource);
    if (operationVar.placements.length === 0) return null;
    model.addExactlyOne(operationVar.placements.map((placement) => placement.presence));
  }

  for (const placements of placementsByResource.values()) {
    if (placements.length > 1) {
      model.addNoOverlap(placements.map((placement) => placement.interval));
    }
  }

  addPrecedenceConstraints(model, input, operationVars);
  addChangeoverConstraints(model, input, operationVars, assignedByOperationResource);
  addTardinessObjective(model, input, operationVars);

  const validationError = await model.validate();
  if (validationError) {
    throw new Error(`Invalid CP-SAT model: ${validationError}`);
  }

  const solver = new CpSolver();
  const status = await solver.solve(model, {
    maxTimeInSeconds: input.timeLimitMs / 1000,
    numSearchWorkers: 1,
  });
  const statusName = solver.statusName(status);

  if (statusName !== "OPTIMAL" && statusName !== "FEASIBLE") {
    return null;
  }

  return operationVars
    .map((operationVar) => toScheduledOperation(solver, operationVar))
    .filter((assignment): assignment is ScheduledOperation => assignment !== null)
    .sort(compareAssignments);
}

function addPlacementChoices(
  model: CpModel,
  input: NormalizedScheduleInput,
  operationVar: OperationVar,
  placementsByResource: Map<string, PlacementVar[]>,
  assignedByOperationResource: Map<string, BoolVar>,
): void {
  for (const resource of input.resources) {
    if (!resource.capabilities.has(operationVar.operation.capability)) continue;

    const placementsForResource: PlacementVar[] = [];
    for (let windowIndex = 0; windowIndex < resource.calendar.length; windowIndex += 1) {
      const window = resource.calendar[windowIndex]!;
      if (window.end - window.start < operationVar.operation.duration) continue;

      const id = operationId(operationVar.operation);
      const presence = model.newBoolVar(`${id}_${resource.id}_window_${windowIndex}`);
      const interval = model.newOptionalIntervalVar(operationVar.start, operationVar.operation.duration, operationVar.end, presence, `${id}_${resource.id}_interval_${windowIndex}`);

      model.add(operationVar.start.ge(window.start)).onlyEnforceIf(presence);
      model.add(operationVar.end.le(window.end)).onlyEnforceIf(presence);

      const placement = { resource, presence, interval };
      operationVar.placements.push(placement);
      placementsForResource.push(placement);
      placementsByResource.get(resource.id)?.push(placement);
    }

    if (placementsForResource.length > 0) {
      const assigned = model.newBoolVar(`${operationId(operationVar.operation)}_${resource.id}_assigned`);
      model.add(assigned.eq(LinearExpr.sum(placementsForResource.map((placement) => placement.presence))));
      assignedByOperationResource.set(operationResourceKey(operationVar.operation, resource.id), assigned);
    }
  }
}

function addPrecedenceConstraints(model: CpModel, input: NormalizedScheduleInput, operationVars: OperationVar[]): void {
  for (const product of input.products) {
    for (let index = 1; index < product.route.length; index += 1) {
      const previous = findOperationVar(operationVars, product.id, index);
      const current = findOperationVar(operationVars, product.id, index + 1);
      model.add(current.start.ge(previous.end));
    }
  }
}

function addChangeoverConstraints(model: CpModel, input: NormalizedScheduleInput, operationVars: OperationVar[], assignedByOperationResource: Map<string, BoolVar>): void {
  for (const resource of input.resources) {
    for (let leftIndex = 0; leftIndex < operationVars.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < operationVars.length; rightIndex += 1) {
        const left = operationVars[leftIndex]!;
        const right = operationVars[rightIndex]!;
        const leftAssigned = assignedByOperationResource.get(operationResourceKey(left.operation, resource.id));
        const rightAssigned = assignedByOperationResource.get(operationResourceKey(right.operation, resource.id));
        if (!leftAssigned || !rightAssigned) continue;

        const leftBeforeRight = model.newBoolVar(`${operationId(left.operation)}_before_${operationId(right.operation)}_${resource.id}`);
        const leftSetup = setupMinutes(input, left.operation.family, right.operation.family);
        const rightSetup = setupMinutes(input, right.operation.family, left.operation.family);

        model.add(right.start.ge(left.end.plus(leftSetup))).onlyEnforceIf([leftAssigned, rightAssigned, leftBeforeRight]);
        model.add(left.start.ge(right.end.plus(rightSetup))).onlyEnforceIf([leftAssigned, rightAssigned, leftBeforeRight.not()]);
      }
    }
  }
}

function addTardinessObjective(model: CpModel, input: NormalizedScheduleInput, operationVars: OperationVar[]): void {
  const tardinessVars = input.products.map((product) => {
    const lastOperation = findOperationVar(operationVars, product.id, product.route.length);
    const tardiness = model.newIntVar(0, Math.max(0, input.horizon.end - product.due), `${product.id}_tardiness`);

    model.add(tardiness.ge(lastOperation.end.minus(product.due)));
    return tardiness;
  });

  const tardinessWeight = operationVars.length * input.horizon.end + 1;
  model.minimize(LinearExpr.sum([...tardinessVars.map((tardiness) => tardiness.times(tardinessWeight)), ...operationVars.map((operationVar) => operationVar.end)]));
}

function toScheduledOperation(solver: CpSolver, operationVar: OperationVar): ScheduledOperation | null {
  const selected = operationVar.placements.find((placement) => solver.booleanValue(placement.presence));
  if (!selected) return null;

  return {
    ...operationVar.operation,
    resource: selected.resource.id,
    start: solver.value(operationVar.start),
    end: solver.value(operationVar.end),
  };
}

function findOperationVar(operationVars: OperationVar[], product: string, stepIndex: number): OperationVar {
  const operationVar = operationVars.find((candidate) => candidate.operation.product === product && candidate.operation.stepIndex === stepIndex);
  if (!operationVar) {
    throw new Error(`Missing operation variable for ${product} step ${stepIndex}`);
  }
  return operationVar;
}

function operationId(operation: Operation): string {
  return `${operation.product}_step_${operation.stepIndex}`;
}

function operationResourceKey(operation: Operation, resourceId: string): string {
  return `${operationId(operation)}::${resourceId}`;
}

function compareAssignments(a: ScheduledOperation, b: ScheduledOperation): number {
  return a.start - b.start || a.end - b.end || a.resource.localeCompare(b.resource) || a.product.localeCompare(b.product) || a.stepIndex - b.stepIndex;
}
