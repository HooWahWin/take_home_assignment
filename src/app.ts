import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createScheduleRouter } from "./routes/scheduleRoutes.js";

export function createApp(): express.Express {
  const app = express();
  const dirname = path.dirname(fileURLToPath(import.meta.url));
  const publicDir = path.resolve(dirname, "../public");
  const examplesDir = path.resolve(dirname, "../examples");

  app.use(express.json({ limit: "1mb" }));
  app.use(express.static(publicDir));
  app.use("/examples", express.static(examplesDir));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use(createScheduleRouter());

  return app;
}
