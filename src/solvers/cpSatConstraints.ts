import { setupMinutes } from "../domain/changeovers.js";
import type { CpSatConstraintBuilder } from "./cpSatModel.js";

const routePrecedenceConstraint: CpSatConstraintBuilder = {
  name: "route_precedence",
  apply: ({ input, model, findOperationVar }) => {
    for (const product of input.products) {
      for (let index = 1; index < product.route.length; index += 1) {
        const previous = findOperationVar(product.id, index);
        const current = findOperationVar(product.id, index + 1);
        model.add(current.start.ge(previous.end));
      }
    }
  },
};

const sequenceDependentChangeoverConstraint: CpSatConstraintBuilder = {
  name: "sequence_dependent_changeovers",
  apply: ({
    assignedByOperationResource,
    input,
    model,
    operationResourceKey,
    operationId,
    operationVars,
  }) => {
    for (const resource of input.resources) {
      for (
        let leftIndex = 0;
        leftIndex < operationVars.length;
        leftIndex += 1
      ) {
        for (
          let rightIndex = leftIndex + 1;
          rightIndex < operationVars.length;
          rightIndex += 1
        ) {
          const left = operationVars[leftIndex]!;
          const right = operationVars[rightIndex]!;
          const leftAssigned = assignedByOperationResource.get(
            operationResourceKey(left.operation, resource.id),
          );
          const rightAssigned = assignedByOperationResource.get(
            operationResourceKey(right.operation, resource.id),
          );
          if (!leftAssigned || !rightAssigned) continue;

          const leftBeforeRight = model.newBoolVar(
            `${operationId(left.operation)}_before_${operationId(right.operation)}_${resource.id}`,
          );
          const leftSetup = setupMinutes(
            input,
            left.operation.family,
            right.operation.family,
          );
          const rightSetup = setupMinutes(
            input,
            right.operation.family,
            left.operation.family,
          );

          model
            .add(right.start.ge(left.end.plus(leftSetup)))
            .onlyEnforceIf([leftAssigned, rightAssigned, leftBeforeRight]);
          model
            .add(left.start.ge(right.end.plus(rightSetup)))
            .onlyEnforceIf([
              leftAssigned,
              rightAssigned,
              leftBeforeRight.not(),
            ]);
        }
      }
    }
  },
};

export const defaultConstraintBuilders = [
  routePrecedenceConstraint,
  sequenceDependentChangeoverConstraint,
] satisfies CpSatConstraintBuilder[];
