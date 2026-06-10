import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  isSupportedObjectiveMode,
  supportedObjectiveModes,
} from "../src/domain/objectives.ts";
import { scheduleClientA } from "../src/services/schedulerService.ts";
import type {
  RawClientAInput,
  RawClientAResource,
  ScheduleResponse,
} from "../src/domain/scheduleTypes.ts";

const sample = JSON.parse(
  await readFile("examples/client-a-sample.json", "utf8"),
) as RawClientAInput;

test("keeps scheduled assignments non-overlapping and in route order", async () => {
  const schedule = await scheduleSample();

  assert.equal(schedule.assignments.length, 11);
  assert.equal(
    schedule.assignments.every(
      (assignment) => assignment.start < assignment.end,
    ),
    true,
  );
  assertScheduleSatisfiesHardConstraints(sample, schedule);
});

test("calculates KPI values from the produced schedule", async () => {
  const schedule = await scheduleSample();

  assert.deepEqual(schedule.kpis, calculateExpectedKpis(sample, schedule));
  assert.deepEqual(schedule.kpis, {
    tardiness_minutes: 0,
    changeover_count: 4,
    changeover_minutes: 80,
    makespan_minutes: 135,
    utilization_pct: {
      "Fill-1": 13,
      "Fill-2": 13,
      "Label-1": 18,
      "Pack-1": 9,
    },
  });
});

test("returns concrete infeasibility reasons when required capacity is missing", async () => {
  const withoutLabels = {
    ...sample,
    resources: sample.resources.filter((resource) => resource.id !== "Label-1"),
  };

  const result = await scheduleClientA(withoutLabels);

  assert.equal(result.ok, false);
  if (result.ok) return;

  assert.equal(result.status, 422);
  assert.equal(result.error.error, "infeasible");
  assert.match(
    result.error.why.join("\n"),
    /No resource has required capability "label"/,
  );
});

test("rejects unsupported objective modes", async () => {
  const result = await scheduleClientA({
    ...sample,
    settings: {
      ...sample.settings,
      objective_mode: "min_makespan",
    },
  });

  assert.equal(result.ok, false);
  if (result.ok) return;

  assert.equal(result.status, 400);
  assert.equal(result.error.error, "invalid_request");
  assert.match(
    result.error.why.join("\n"),
    /Unsupported objective_mode "min_makespan"/,
  );
});

test("keeps supported objective modes centralized", () => {
  assert.deepEqual(supportedObjectiveModes, ["min_tardiness"]);
  assert.equal(isSupportedObjectiveMode("min_tardiness"), true);
  assert.equal(isSupportedObjectiveMode("min_makespan"), false);
});

async function scheduleSample(): Promise<ScheduleResponse> {
  const result = await scheduleClientA(sample);
  if (!result.ok) {
    assert.fail(
      `Expected sample schedule to be feasible: ${result.error.why.join("\n")}`,
    );
  }
  return result.value;
}

function assertScheduleSatisfiesHardConstraints(
  input: RawClientAInput,
  schedule: ScheduleResponse,
): void {
  const resourcesById = new Map(
    input.resources.map((resource) => [resource.id, resource]),
  );
  const productsById = new Map(
    input.products.map((product) => [product.id, product]),
  );

  for (const assignment of schedule.assignments) {
    const resource = resourcesById.get(assignment.resource);
    const product = productsById.get(assignment.product);
    assert.ok(resource, `unknown resource ${assignment.resource}`);
    assert.ok(product, `unknown product ${assignment.product}`);
    const routeStep = product.route[assignment.step_index - 1];
    assert.ok(
      routeStep,
      `unknown route step ${assignment.product}.${assignment.step_index}`,
    );
    assert.equal(resource.capabilities.includes(assignment.capability), true);
    assert.equal(routeStep.capability, assignment.capability);
    assert.equal(
      minutesBetween(assignment.start, assignment.end),
      routeStep.duration_minutes,
    );
    assert.equal(
      fitsCalendar(assignment, resource),
      true,
      `${assignment.product}.${assignment.step_index} must fit one calendar window`,
    );
  }

  for (const product of input.products) {
    const productAssignments = schedule.assignments
      .filter((assignment) => assignment.product === product.id)
      .sort((a, b) => a.step_index - b.step_index);

    assert.equal(productAssignments.length, product.route.length);
    for (let index = 1; index < productAssignments.length; index += 1) {
      assert.ok(
        toMinute(productAssignments[index - 1]!.end) <=
          toMinute(productAssignments[index]!.start),
      );
    }
  }

  for (const resource of input.resources) {
    const resourceAssignments = schedule.assignments
      .filter((assignment) => assignment.resource === resource.id)
      .sort((a, b) => toMinute(a.start) - toMinute(b.start));

    for (let index = 1; index < resourceAssignments.length; index += 1) {
      const previous = resourceAssignments[index - 1]!;
      const current = resourceAssignments[index]!;
      const setup = changeoverMinutes(
        input,
        familyFor(input, previous.product),
        familyFor(input, current.product),
      );
      assert.ok(toMinute(previous.end) + setup <= toMinute(current.start));
    }
  }
}

function calculateExpectedKpis(
  input: RawClientAInput,
  schedule: ScheduleResponse,
): ScheduleResponse["kpis"] {
  const tardinessMinutes = input.products.reduce((sum, product) => {
    const completion = Math.max(
      ...schedule.assignments
        .filter((assignment) => assignment.product === product.id)
        .map((assignment) => toMinute(assignment.end)),
    );
    return sum + Math.max(0, completion - toMinute(product.due));
  }, 0);
  let changeoverCount = 0;
  let changeoverMinutesTotal = 0;

  for (const resource of input.resources) {
    const resourceAssignments = schedule.assignments
      .filter((assignment) => assignment.resource === resource.id)
      .sort((a, b) => toMinute(a.start) - toMinute(b.start));

    for (let index = 1; index < resourceAssignments.length; index += 1) {
      const previous = resourceAssignments[index - 1]!;
      const current = resourceAssignments[index]!;
      const setup = changeoverMinutes(
        input,
        familyFor(input, previous.product),
        familyFor(input, current.product),
      );
      if (setup > 0) {
        changeoverCount += 1;
        changeoverMinutesTotal += setup;
      }
    }
  }

  const starts = schedule.assignments.map((assignment) =>
    toMinute(assignment.start),
  );
  const ends = schedule.assignments.map((assignment) =>
    toMinute(assignment.end),
  );

  return {
    tardiness_minutes: tardinessMinutes,
    changeover_count: changeoverCount,
    changeover_minutes: changeoverMinutesTotal,
    makespan_minutes: Math.max(...ends) - Math.min(...starts),
    utilization_pct: Object.fromEntries(
      input.resources.map((resource) => {
        const assignedMinutes = schedule.assignments
          .filter((assignment) => assignment.resource === resource.id)
          .reduce(
            (sum, assignment) =>
              sum + minutesBetween(assignment.start, assignment.end),
            0,
          );
        const availableMinutes = resource.calendar.reduce(
          (sum, [start, end]) => sum + minutesBetween(start, end),
          0,
        );
        return [
          resource.id,
          Math.round((assignedMinutes / availableMinutes) * 100),
        ];
      }),
    ),
  };
}

function fitsCalendar(
  assignment: ScheduleResponse["assignments"][number],
  resource: RawClientAResource,
): boolean {
  const start = toMinute(assignment.start);
  const end = toMinute(assignment.end);
  return resource.calendar.some(
    ([windowStart, windowEnd]) =>
      toMinute(windowStart) <= start && end <= toMinute(windowEnd),
  );
}

function changeoverMinutes(
  input: typeof sample,
  fromFamily: string,
  toFamily: string,
): number {
  return (
    input.changeover_matrix_minutes.values[`${fromFamily}->${toFamily}`] ?? 0
  );
}

function familyFor(input: RawClientAInput, productId: string): string {
  return (
    input.products.find((product) => product.id === productId)?.family ?? ""
  );
}

function minutesBetween(start: string, end: string): number {
  return toMinute(end) - toMinute(start);
}

function toMinute(value: string): number {
  return Math.floor(new Date(value).getTime() / 60000);
}
