export const supportedObjectiveModes = ["min_tardiness"] as const;

export type ObjectiveMode = (typeof supportedObjectiveModes)[number];

export const defaultObjectiveMode: ObjectiveMode = "min_tardiness";

export function isSupportedObjectiveMode(
  value: unknown,
): value is ObjectiveMode {
  return (
    typeof value === "string" &&
    supportedObjectiveModes.includes(value as ObjectiveMode)
  );
}
