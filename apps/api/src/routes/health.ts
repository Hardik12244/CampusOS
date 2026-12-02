import { Router, type Request, type Response } from "express";
import { checkDatabaseConnection } from "@campus-os/database";
import { logger } from "../utils/logger.js";

const SERVICE_NAME = "campus-os-api";

export const healthRouter: Router = Router();

healthRouter.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    service: SERVICE_NAME,
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get("/ready", async (_req: Request, res: Response) => {
  try {
    await checkDatabaseConnection();

    res.status(200).json({
      status: "ready",
      service: SERVICE_NAME,
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error("Database readiness check failed", {
      message: error instanceof Error ? error.message : "Unknown database error",
    });

    res.status(503).json({
      status: "unavailable",
      service: SERVICE_NAME,
      database: "disconnected",
      timestamp: new Date().toISOString(),
    });
  }
});
