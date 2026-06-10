import { parseClientAInput } from "../clients/clientAParser.js";
import { explainInfeasible } from "../domain/infeasibility.js";
import { toScheduleResponse } from "../domain/scheduleResponse.js";
import { solveWithCpSat } from "../solvers/cpSatScheduler.js";
import type { ScheduleResult } from "../domain/scheduleTypes.js";

export async function scheduleClientA(body: unknown): Promise<ScheduleResult> {
  const parsed = parseClientAInput(body);

  if ("error" in parsed) {
    return { ok: false, status: 400, error: parsed };
  }

  const assignments = await solveWithCpSat(parsed);
  if (!assignments) {
    return {
      ok: false,
      status: 422,
      error: {
        error: "infeasible",
        why: explainInfeasible(parsed),
      },
    };
  }

  return { ok: true, value: toScheduleResponse(parsed, assignments) };
}
