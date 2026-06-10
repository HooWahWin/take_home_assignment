import { scheduleClientA } from "../services/schedulerService.js";
import type { Request, Response } from "express";

export async function postSchedule(req: Request, res: Response): Promise<void> {
  const result = await scheduleClientA(req.body);

  if (!result.ok) {
    res.status(result.status).json(result.error);
    return;
  }

  res.json(result.value);
}
