import type { NormalizedScheduleInput } from "./scheduleTypes.js";

export function explainInfeasible(input: NormalizedScheduleInput): string[] {
  const reasons: string[] = [];

  for (const product of input.products) {
    for (const step of product.route) {
      const eligible = input.resources.filter((resource) =>
        resource.capabilities.has(step.capability),
      );
      if (eligible.length === 0) {
        reasons.push(
          `No resource has required capability "${step.capability}" for product ${product.id} step ${step.stepIndex}`,
        );
        continue;
      }
      if (
        !eligible.some((resource) =>
          resource.calendar.some(
            (window) => window.end - window.start >= step.duration,
          ),
        )
      ) {
        reasons.push(
          `No ${step.capability} calendar window can fit product ${product.id} step ${step.stepIndex} (${step.duration} minutes)`,
        );
      }
    }
  }

  for (const resource of input.resources) {
    if (resource.calendar.length === 0) {
      reasons.push(`${resource.id} has no working time inside the horizon`);
    }
  }

  return reasons.length > 0
    ? reasons
    : [
        "No feasible placement satisfies eligibility, precedence, calendar, no-overlap, and changeover constraints",
      ];
}
