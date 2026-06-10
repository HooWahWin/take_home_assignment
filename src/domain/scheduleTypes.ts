import type { ObjectiveMode } from "./objectives.js";

export type { ObjectiveMode } from "./objectives.js";

export type RawClientAInput = {
  horizon: { start: string; end: string };
  resources: RawClientAResource[];
  changeover_matrix_minutes: { values: Record<string, number> };
  products: RawClientAProduct[];
  settings?: { time_limit_seconds?: number; objective_mode?: string };
};

export type RawClientAResource = {
  id: string;
  capabilities: string[];
  calendar: [string, string][];
};

export type RawClientAProduct = {
  id: string;
  family: string;
  due: string;
  route: { capability: string; duration_minutes: number }[];
};

export type TimeWindow = {
  start: number;
  end: number;
};

export type NormalizedScheduleInput = {
  horizon: TimeWindow;
  resources: Resource[];
  products: Product[];
  changeovers: Record<string, number>;
  objectiveMode: ObjectiveMode;
  zeroMs: number;
  timeLimitMs: number;
};

export type Resource = {
  id: string;
  capabilities: Set<string>;
  calendar: TimeWindow[];
};

export type Product = {
  id: string;
  family: string;
  due: number;
  route: Operation[];
};

export type Operation = {
  product: string;
  family: string;
  stepIndex: number;
  capability: string;
  duration: number;
};

export type ScheduledOperation = Operation & {
  resource: string;
  start: number;
  end: number;
};

export type ScheduleResponse = {
  assignments: ScheduleAssignmentResponse[];
  kpis: ScheduleKpis;
};

export type ScheduleAssignmentResponse = {
  product: string;
  step_index: number;
  capability: string;
  resource: string;
  start: string;
  end: string;
};

export type ScheduleKpis = {
  tardiness_minutes: number;
  changeover_count: number;
  changeover_minutes: number;
  makespan_minutes: number;
  utilization_pct: Record<string, number>;
};

export type ApiErrorResponse = {
  error: "infeasible" | "invalid_request";
  why: string[];
};

export type ScheduleResult =
  | { ok: true; value: ScheduleResponse }
  | { ok: false; status: number; error: ApiErrorResponse };
