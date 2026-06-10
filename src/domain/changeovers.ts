import type { NormalizedScheduleInput } from "./scheduleTypes.js";

export function setupMinutes(
  input: NormalizedScheduleInput,
  fromFamily: string,
  toFamily: string,
): number {
  return input.changeovers[`${fromFamily}->${toFamily}`] ?? 0;
}
