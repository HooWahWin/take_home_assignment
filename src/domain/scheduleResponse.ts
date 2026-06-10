import { calculateKpis } from "./kpis.js";
import { formatMinute } from "./time.js";
import type {
  NormalizedScheduleInput,
  ScheduledOperation,
  ScheduleResponse,
} from "./scheduleTypes.js";

export function toScheduleResponse(
  input: NormalizedScheduleInput,
  assignments: ScheduledOperation[],
): ScheduleResponse {
  return {
    assignments: assignments.map((assignment) => ({
      product: assignment.product,
      step_index: assignment.stepIndex,
      capability: assignment.capability,
      resource: assignment.resource,
      start: formatMinute(input, assignment.start),
      end: formatMinute(input, assignment.end),
    })),
    kpis: calculateKpis(input, assignments),
  };
}
