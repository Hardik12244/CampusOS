import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import {
  createDisputeSchema,
  createModerationReportSchema,
  disputeJobParamSchema,
} from "./disputes.schemas.js";
import { createJobDispute, createModerationReport, listJobDisputes } from "./disputes.service.js";

export async function createJobDisputeController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = disputeJobParamSchema.parse(req.params);
  const input = createDisputeSchema.parse(req.body);
  const result = await createJobDispute({ jobId, auth: req.auth, input });
  res.status(201).json(result);
}

export async function listJobDisputesController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = disputeJobParamSchema.parse(req.params);
  const result = await listJobDisputes({ jobId, auth: req.auth });
  res.json(result);
}

export async function createModerationReportController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const input = createModerationReportSchema.parse(req.body);
  const result = await createModerationReport({ auth: req.auth, input });
  res.status(201).json(result);
}
