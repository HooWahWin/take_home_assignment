import {
  defaultObjectiveMode,
  isSupportedObjectiveMode,
} from "../domain/objectives.js";
import { parseDateMinute } from "../domain/time.js";
import type {
  ApiErrorResponse,
  NormalizedScheduleInput,
  RawClientAInput,
  Resource,
  TimeWindow,
} from "../domain/scheduleTypes.js";

export function parseClientAInput(
  body: unknown,
): NormalizedScheduleInput | ApiErrorResponse {
  if (!isObject(body)) {
    return {
      error: "invalid_request",
      why: ["Request body must be a JSON object"],
    };
  }

  const input = body as RawClientAInput;
  const why: string[] = [];
  const requestedObjectiveMode = input.settings?.objective_mode;

  if (
    requestedObjectiveMode &&
    !isSupportedObjectiveMode(requestedObjectiveMode)
  ) {
    why.push(
      `Unsupported objective_mode "${requestedObjectiveMode}"; only ${defaultObjectiveMode} is implemented`,
    );
  }

  const horizonStartAbsolute = parseDateMinute(input.horizon?.start);
  const horizonEndAbsolute = parseDateMinute(input.horizon?.end);

  if (
    horizonStartAbsolute === null ||
    horizonEndAbsolute === null ||
    horizonEndAbsolute <= horizonStartAbsolute
  ) {
    why.push(
      "Horizon must have valid start and end timestamps, with end after start",
    );
  }

  if (!Array.isArray(input.resources) || input.resources.length === 0) {
    why.push("At least one resource is required");
  }

  if (!Array.isArray(input.products) || input.products.length === 0) {
    why.push("At least one product is required");
  }

  if (
    why.length > 0 ||
    horizonStartAbsolute === null ||
    horizonEndAbsolute === null
  ) {
    return { error: "invalid_request", why };
  }

  const horizonEnd = horizonEndAbsolute - horizonStartAbsolute;
  const resources = parseResources(
    input,
    horizonStartAbsolute,
    horizonEnd,
    why,
  );
  const products = input.products.flatMap((raw) => {
    const dueAbsolute = parseDateMinute(raw.due);
    if (
      !raw.id ||
      !raw.family ||
      dueAbsolute === null ||
      !Array.isArray(raw.route) ||
      raw.route.length === 0
    ) {
      why.push(
        "Each product must include id, family, due, and a non-empty route",
      );
      return [];
    }

    const route = raw.route.map((step, index) => ({
      product: raw.id,
      family: raw.family,
      stepIndex: index + 1,
      capability: step.capability,
      duration: step.duration_minutes,
    }));

    for (const step of route) {
      if (
        !step.capability ||
        !Number.isInteger(step.duration) ||
        step.duration <= 0
      ) {
        why.push(`Product ${raw.id} has an invalid route step`);
      }
    }

    return [
      {
        id: raw.id,
        family: raw.family,
        due: dueAbsolute - horizonStartAbsolute,
        route,
      },
    ];
  });

  if (why.length > 0) {
    return { error: "invalid_request", why };
  }

  return {
    horizon: { start: 0, end: horizonEnd },
    resources,
    products,
    changeovers: input.changeover_matrix_minutes?.values ?? {},
    objectiveMode:
      requestedObjectiveMode && isSupportedObjectiveMode(requestedObjectiveMode)
        ? requestedObjectiveMode
        : defaultObjectiveMode,
    zeroMs: new Date(input.horizon.start).getTime(),
    timeLimitMs: Math.max(
      100,
      (input.settings?.time_limit_seconds ?? 30) * 1000,
    ),
  };
}

function parseResources(
  input: RawClientAInput,
  horizonStartAbsolute: number,
  horizonEnd: number,
  why: string[],
): Resource[] {
  const resources: Resource[] = [];

  for (const raw of input.resources) {
    if (
      !raw.id ||
      !Array.isArray(raw.capabilities) ||
      !Array.isArray(raw.calendar)
    ) {
      why.push("Each resource must include id, capabilities, and calendar");
      continue;
    }

    const calendar = raw.calendar
      .map(([startRaw, endRaw]) =>
        parseCalendarWindow(startRaw, endRaw, horizonStartAbsolute, horizonEnd),
      )
      .filter(
        (window): window is TimeWindow =>
          window !== null && window.end > window.start,
      )
      .sort((a, b) => a.start - b.start);

    resources.push({
      id: raw.id,
      capabilities: new Set(raw.capabilities),
      calendar,
    });
  }

  return resources;
}

function parseCalendarWindow(
  startRaw: unknown,
  endRaw: unknown,
  horizonStartAbsolute: number,
  horizonEnd: number,
): TimeWindow | null {
  const startAbsolute = parseDateMinute(startRaw);
  const endAbsolute = parseDateMinute(endRaw);
  if (
    startAbsolute === null ||
    endAbsolute === null ||
    endAbsolute <= startAbsolute
  )
    return null;

  return {
    start: Math.max(startAbsolute - horizonStartAbsolute, 0),
    end: Math.min(endAbsolute - horizonStartAbsolute, horizonEnd),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
