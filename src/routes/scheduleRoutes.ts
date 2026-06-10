import { Router } from "express";
import { postSchedule } from "../controllers/scheduleController.js";

export function createScheduleRouter(): Router {
  const router = Router();
  router.post("/schedule", postSchedule);
  return router;
}
