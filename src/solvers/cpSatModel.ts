import { CpModel, LinearExpr } from "or-tools-wasm/cp-sat";
import type {
  BoolVar,
  IntervalVar,
  IntVar,
  LinearExprLike,
} from "or-tools-wasm/cp-sat";
import type { ObjectiveMode } from "../domain/objectives.js";
import type {
  NormalizedScheduleInput,
  Operation,
  Resource,
} from "../domain/scheduleTypes.js";

export type OperationVar = {
  operation: Operation;
  start: IntVar;
  end: IntVar;
  placements: PlacementVar[];
};

export type PlacementVar = {
  resource: Resource;
  presence: BoolVar;
  interval: IntervalVar;
};

export type CpSatModelContext = {
  model: CpModel;
  input: NormalizedScheduleInput;
  operationVars: OperationVar[];
  placementsByResource: Map<string, PlacementVar[]>;
  assignedByOperationResource: Map<string, BoolVar>;
  findOperationVar: (product: string, stepIndex: number) => OperationVar;
  operationId: (operation: Operation) => string;
  operationResourceKey: (operation: Operation, resourceId: string) => string;
};

export type CpSatConstraintBuilder = {
  name: string;
  apply: (context: CpSatModelContext) => void;
};

export type CpSatObjectiveBuilder = {
  objectiveMode: ObjectiveMode;
  build: (context: CpSatModelContext) => LinearExprLike;
};

export function buildCpSatModelContext(
  input: NormalizedScheduleInput,
): CpSatModelContext | null {
  const model = new CpModel();
  const operations = input.products.flatMap((product) => product.route);
  const operationVars: OperationVar[] = operations.map((operation) => ({
    operation,
    start: model.newIntVar(
      input.horizon.start,
      input.horizon.end,
      `${operationId(operation)}_start`,
    ),
    end: model.newIntVar(
      input.horizon.start,
      input.horizon.end,
      `${operationId(operation)}_end`,
    ),
    placements: [],
  }));
  const assignedByOperationResource = new Map<string, BoolVar>();
  const placementsByResource = new Map<string, PlacementVar[]>(
    input.resources.map((resource) => [resource.id, []]),
  );

  const context: CpSatModelContext = {
    model,
    input,
    operationVars,
    placementsByResource,
    assignedByOperationResource,
    findOperationVar: (product, stepIndex) =>
      findOperationVar(operationVars, product, stepIndex),
    operationId,
    operationResourceKey,
  };

  for (const operationVar of operationVars) {
    addPlacementChoices(context, operationVar);
    if (operationVar.placements.length === 0) return null;
    model.addExactlyOne(
      operationVar.placements.map((placement) => placement.presence),
    );
  }

  for (const placements of placementsByResource.values()) {
    if (placements.length > 1) {
      model.addNoOverlap(placements.map((placement) => placement.interval));
    }
  }

  return context;
}

function addPlacementChoices(
  context: CpSatModelContext,
  operationVar: OperationVar,
): void {
  const { assignedByOperationResource, input, model, placementsByResource } =
    context;

  for (const resource of input.resources) {
    if (!resource.capabilities.has(operationVar.operation.capability)) continue;

    const placementsForResource: PlacementVar[] = [];
    for (
      let windowIndex = 0;
      windowIndex < resource.calendar.length;
      windowIndex += 1
    ) {
      const window = resource.calendar[windowIndex]!;
      if (window.end - window.start < operationVar.operation.duration) continue;

      const id = operationId(operationVar.operation);
      const presence = model.newBoolVar(
        `${id}_${resource.id}_window_${windowIndex}`,
      );
      const interval = model.newOptionalIntervalVar(
        operationVar.start,
        operationVar.operation.duration,
        operationVar.end,
        presence,
        `${id}_${resource.id}_interval_${windowIndex}`,
      );

      model.add(operationVar.start.ge(window.start)).onlyEnforceIf(presence);
      model.add(operationVar.end.le(window.end)).onlyEnforceIf(presence);

      const placement = { resource, presence, interval };
      operationVar.placements.push(placement);
      placementsForResource.push(placement);
      placementsByResource.get(resource.id)?.push(placement);
    }

    if (placementsForResource.length > 0) {
      const assigned = model.newBoolVar(
        `${operationId(operationVar.operation)}_${resource.id}_assigned`,
      );
      model.add(
        assigned.eq(
          LinearExpr.sum(
            placementsForResource.map((placement) => placement.presence),
          ),
        ),
      );
      assignedByOperationResource.set(
        operationResourceKey(operationVar.operation, resource.id),
        assigned,
      );
    }
  }
}

function findOperationVar(
  operationVars: OperationVar[],
  product: string,
  stepIndex: number,
): OperationVar {
  const operationVar = operationVars.find(
    (candidate) =>
      candidate.operation.product === product &&
      candidate.operation.stepIndex === stepIndex,
  );
  if (!operationVar) {
    throw new Error(
      `Missing operation variable for ${product} step ${stepIndex}`,
    );
  }
  return operationVar;
}

function operationId(operation: Operation): string {
  return `${operation.product}_step_${operation.stepIndex}`;
}

function operationResourceKey(
  operation: Operation,
  resourceId: string,
): string {
  return `${operationId(operation)}::${resourceId}`;
}
