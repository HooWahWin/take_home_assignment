import { LinearExpr } from "or-tools-wasm/cp-sat";
import type { ObjectiveMode } from "../domain/objectives.js";
import type { CpSatObjectiveBuilder } from "./cpSatModel.js";

const minTardinessObjective: CpSatObjectiveBuilder = {
  objectiveMode: "min_tardiness",
  build: ({ input, model, operationVars, findOperationVar }) => {
    const tardinessVars = input.products.map((product) => {
      const lastOperation = findOperationVar(product.id, product.route.length);
      const tardiness = model.newIntVar(
        0,
        Math.max(0, input.horizon.end - product.due),
        `${product.id}_tardiness`,
      );

      model.add(tardiness.ge(lastOperation.end.minus(product.due)));
      return tardiness;
    });

    const tardinessWeight = operationVars.length * input.horizon.end + 1;
    return LinearExpr.sum([
      ...tardinessVars.map((tardiness) => tardiness.times(tardinessWeight)),
      ...operationVars.map((operationVar) => operationVar.end),
    ]);
  },
};

const objectiveBuilders: Record<ObjectiveMode, CpSatObjectiveBuilder> = {
  min_tardiness: minTardinessObjective,
};

export function getObjectiveBuilder(
  objectiveMode: ObjectiveMode,
): CpSatObjectiveBuilder {
  return objectiveBuilders[objectiveMode];
}
