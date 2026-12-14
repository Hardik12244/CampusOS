import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import {
  createDisputeSchema,
  createModerationReportSchema,
  disputeIdParamSchema,
  disputeJobParamSchema,
  respondDisputeSchema,
} from "./disputes.schemas.js";
import {
  createJobDispute,
  createModerationReport,
  getDisputeEvidenceForDownload,
  listJobDisputes,
  respondToDispute,
} from "./disputes.service.js";

function extractUploadedFiles(req: Request): UploadedFileInput[] {
  if (!Array.isArray(req.files)) {
    return [];
  }
  return req.files.map((file) => ({
    buffer: file.buffer,
    originalname: file.originalname,
    mimetype: file.mimetype,
  }));
}

export async function createJobDisputeController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = disputeJobParamSchema.parse(req.params);
  const input = createDisputeSchema.parse(req.body);
  const files = extractUploadedFiles(req);
  const result = await createJobDispute({ jobId, auth: req.auth, input, files });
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

export async function respondToDisputeController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { disputeId } = disputeIdParamSchema.parse(req.params);
  const input = respondDisputeSchema.parse(req.body);
  const files = extractUploadedFiles(req);
  const result = await respondToDispute({ disputeId, auth: req.auth, input, files });
  res.status(200).json(result);
}

export async function downloadDisputeEvidenceController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const disputeId = typeof req.params.disputeId === "string" ? req.params.disputeId : "";
  const attachmentId = typeof req.params.attachmentId === "string" ? req.params.attachmentId : "";
  if (!disputeId || !attachmentId) {
    throw new AppError(400, "INVALID_PARAMS", "Dispute ID and attachment ID are required");
  }
  const file = await getDisputeEvidenceForDownload({
    disputeId,
    attachmentId,
    auth: req.auth,
  });
  const disposition = req.query.download === "1" ? "attachment" : "inline";
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader(
    "Content-Disposition",
    `${disposition}; filename="${file.originalFilename.replace(/"/g, "")}"`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(file.buffer);
}

export async function createModerationReportController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const input = createModerationReportSchema.parse(req.body);
  const result = await createModerationReport({ auth: req.auth, input });
  res.status(201).json(result);
}
