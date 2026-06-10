import { CpSolver } from "or-tools-wasm/cp-sat";
import { defaultConstraintBuilders } from "./cpSatConstraints.js";
import { buildCpSatModelContext } from "./cpSatModel.js";
import { getObjectiveBuilder } from "./cpSatObjectives.js";
import type { OperationVar } from "./cpSatModel.js";
import type {
  NormalizedScheduleInput,
  ScheduledOperation,
} from "../domain/scheduleTypes.js";

export async function solveWithCpSat(
  input: NormalizedScheduleInput,
): Promise<ScheduledOperation[] | null> {
  const context = buildCpSatModelContext(input);
  if (!context) return null;

  for (const constraintBuilder of defaultConstraintBuilders) {
    constraintBuilder.apply(context);
  }

  const objectiveBuilder = getObjectiveBuilder(input.objectiveMode);
  context.model.minimize(objectiveBuilder.build(context));

  const validationError = await context.model.validate();
  if (validationError) {
    throw new Error(`Invalid CP-SAT model: ${validationError}`);
  }

  const solver = new CpSolver();
  const status = await solver.solve(context.model, {
    maxTimeInSeconds: input.timeLimitMs / 1000,
    numSearchWorkers: 1,
  });
  const statusName = solver.statusName(status);

  if (statusName !== "OPTIMAL" && statusName !== "FEASIBLE") {
    return null;
  }

  return context.operationVars
    .map((operationVar) => toScheduledOperation(solver, operationVar))
    .filter(
      (assignment): assignment is ScheduledOperation => assignment !== null,
    )
    .sort(compareAssignments);
}

function toScheduledOperation(
  solver: CpSolver,
  operationVar: OperationVar,
): ScheduledOperation | null {
  const selected = operationVar.placements.find((placement) =>
    solver.booleanValue(placement.presence),
  );
  if (!selected) return null;

  return {
    ...operationVar.operation,
    resource: selected.resource.id,
    start: solver.value(operationVar.start),
    end: solver.value(operationVar.end),
  };
}

function compareAssignments(
  a: ScheduledOperation,
  b: ScheduledOperation,
): number {
  return (
    a.start - b.start ||
    a.end - b.end ||
    a.resource.localeCompare(b.resource) ||
    a.product.localeCompare(b.product) ||
    a.stepIndex - b.stepIndex
  );
}
