import type { NormalizedScheduleInput } from "./scheduleTypes.js";

export function parseDateMinute(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor(date.getTime() / 60000);
}

export function formatMinute(
  input: NormalizedScheduleInput,
  minute: number,
): string {
  const date = new Date(input.zeroMs + (minute - input.horizon.start) * 60000);
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}
