import type { Request, Response } from "express";
import { resolveActiveCollege } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  browseAssignmentsQuerySchema,
  createAssignmentSchema,
  myAssignmentsQuerySchema,
  updateAssignmentBudgetSchema,
  updateAssignmentSchema,
} from "./assignments.schemas.js";
import {
  browseAssignmentRequests,
  createAssignmentRequest,
  deleteAssignmentRequest,
  getAssignmentRequestById,
  getAttachmentForDownload,
  getMyAssignmentRequests,
  updateAssignmentBudget,
  updateAssignmentRequest,
  type UploadedFileInput,
} from "./assignments.service.js";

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

export async function createAssignmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const input = createAssignmentSchema.parse(req.body);
  const files = extractUploadedFiles(req);

  const request = await createAssignmentRequest({
    requesterId: req.auth.user.id,
    collegeId: activeCollege.collegeId,
    input,
    files,
  });

  res.status(201).json({ request });
}

export async function browseAssignmentsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const query = browseAssignmentsQuerySchema.parse(req.query);

  const result = await browseAssignmentRequests({
    collegeId: activeCollege.collegeId,
    currentUserId: req.auth.user.id,
    query,
  });

  res.status(200).json(result);
}

export async function myAssignmentsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const query = myAssignmentsQuerySchema.parse(req.query);

  const result = await getMyAssignmentRequests({
    requesterId: req.auth.user.id,
    collegeId: activeCollege.collegeId,
    query,
  });

  res.status(200).json(result);
}

export async function getAssignmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.id === "string" ? req.params.id : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const request = await getAssignmentRequestById({
    requestId,
    auth: req.auth,
  });

  res.status(200).json({ request });
}

export async function updateAssignmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.id === "string" ? req.params.id : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const input = updateAssignmentSchema.parse(req.body);
  const files = extractUploadedFiles(req);

  const request = await updateAssignmentRequest({
    requestId,
    auth: req.auth,
    input,
    files,
  });

  res.status(200).json({ request });
}

export async function updateAssignmentBudgetController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.id === "string" ? req.params.id : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const input = updateAssignmentBudgetSchema.parse(req.body);
  const request = await updateAssignmentBudget({
    requestId,
    auth: req.auth,
    input,
  });

  res.status(200).json({ request });
}

export async function deleteAssignmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.id === "string" ? req.params.id : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  await deleteAssignmentRequest({
    requestId,
    auth: req.auth,
  });

  res.status(200).json({ message: "Assignment request deleted" });
}

export async function downloadAttachmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.id === "string" ? req.params.id : "";
  const attachmentId = typeof req.params.attachmentId === "string" ? req.params.attachmentId : "";
  if (!requestId || !attachmentId) {
    throw new AppError(400, "INVALID_PARAMS", "Request ID and attachment ID are required");
  }

  const file = await getAttachmentForDownload({
    requestId,
    attachmentId,
    auth: req.auth,
  });

  const downloadMode = req.query.download === "1" ? "attachment" : "inline";
  const safeHeaderFilename = file.originalFilename.replace(/["\\\r\n]/g, "_");

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", `${downloadMode}; filename="${safeHeaderFilename}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(file.buffer);
}
