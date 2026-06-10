import { setupMinutes } from "./changeovers.js";
import type {
  NormalizedScheduleInput,
  ScheduledOperation,
  ScheduleKpis,
} from "./scheduleTypes.js";

export function calculateKpis(
  input: NormalizedScheduleInput,
  assignments: ScheduledOperation[],
): ScheduleKpis {
  const changeovers = calculateChangeovers(input, assignments);
  return {
    tardiness_minutes: calculateTardiness(input, assignments),
    changeover_count: changeovers.count,
    changeover_minutes: changeovers.minutes,
    makespan_minutes: calculateMakespan(assignments),
    utilization_pct: calculateUtilization(input, assignments),
  };
}

function calculateTardiness(
  input: NormalizedScheduleInput,
  assignments: ScheduledOperation[],
): number {
  return input.products.reduce((sum, product) => {
    const completion = Math.max(
      ...assignments
        .filter((assignment) => assignment.product === product.id)
        .map((assignment) => assignment.end),
    );
    return sum + Math.max(0, completion - product.due);
  }, 0);
}

function calculateChangeovers(
  input: NormalizedScheduleInput,
  assignments: ScheduledOperation[],
): { count: number; minutes: number } {
  let count = 0;
  let minutes = 0;

  for (const resource of input.resources) {
    const scheduled = assignments
      .filter((assignment) => assignment.resource === resource.id)
      .sort((a, b) => a.start - b.start);
    for (let index = 1; index < scheduled.length; index += 1) {
      const previous = scheduled[index - 1]!;
      const current = scheduled[index]!;
      const setup = setupMinutes(input, previous.family, current.family);
      if (setup > 0) {
        count += 1;
        minutes += setup;
      }
    }
  }

  return { count, minutes };
}

function calculateMakespan(assignments: ScheduledOperation[]): number {
  if (assignments.length === 0) return 0;
  const starts = assignments.map((assignment) => assignment.start);
  const ends = assignments.map((assignment) => assignment.end);
  return Math.max(...ends) - Math.min(...starts);
}

function calculateUtilization(
  input: NormalizedScheduleInput,
  assignments: ScheduledOperation[],
): Record<string, number> {
  return Object.fromEntries(
    input.resources.map((resource) => {
      const processing = assignments
        .filter((assignment) => assignment.resource === resource.id)
        .reduce((sum, assignment) => sum + assignment.duration, 0);
      const available = resource.calendar.reduce(
        (sum, window) => sum + window.end - window.start,
        0,
      );
      return [
        resource.id,
        available === 0 ? 0 : Math.round((processing / available) * 100),
      ];
    }),
  );
}
