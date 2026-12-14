import type { Request, Response } from "express";
import { resolveActiveCollege } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import {
  confirmHandoverSchema,
  createJobReviewSchema,
  initiateCancellationSchema,
  listJobActivitiesQuerySchema,
  listJobSubmissionsQuerySchema,
  listMyJobsQuerySchema,
  proposeAmendmentSchema,
  readyForHandoverSchema,
  requestRevisionSchema,
  respondAmendmentSchema,
  scheduleHandoverSchema,
  submitDeliverableSchema,
} from "./jobs.schemas.js";
import {
  acceptCancellation,
  approveFinalDelivery,
  confirmHandoverAndPayment,
  getDeliverableAttachmentForDownload,
  getJobDetails,
  initiateCancellation,
  listJobActivities,
  listJobReviews,
  listJobSubmissions,
  listMyJobs,
  markReadyForHandover,
  proposeAgreementAmendment,
  rejectCancellation,
  requestRevision,
  respondAgreementAmendment,
  scheduleHandover,
  startWork,
  submitDeliverable,
  submitJobReview,
} from "./jobs.service.js";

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

export async function listMyJobsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const query = listMyJobsQuerySchema.parse(req.query);
  const result = await listMyJobs({
    auth: req.auth,
    collegeId: activeCollege.collegeId,
    query,
  });

  res.status(200).json(result);
}

export async function getJobDetailsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const details = await getJobDetails({ jobId, auth: req.auth });
  res.status(200).json(details);
}

export async function startWorkController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const job = await startWork({ jobId, auth: req.auth });
  res.status(200).json({ job });
}

export async function submitDeliverableController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const input = submitDeliverableSchema.parse(req.body);
  const files = extractUploadedFiles(req);
  const result = await submitDeliverable({
    jobId,
    auth: req.auth,
    input,
    files,
  });

  res.status(201).json(result);
}

export async function listJobSubmissionsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const query = listJobSubmissionsQuerySchema.parse(req.query);
  const result = await listJobSubmissions({ jobId, auth: req.auth, query });
  res.status(200).json(result);
}

export async function downloadDeliverableAttachmentController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const submissionId = typeof req.params.submissionId === "string" ? req.params.submissionId : "";
  const attachmentId = typeof req.params.attachmentId === "string" ? req.params.attachmentId : "";
  if (!jobId || !submissionId || !attachmentId) {
    throw new AppError(
      400,
      "INVALID_PARAMS",
      "Job ID, submission ID, and attachment ID are required",
    );
  }

  const file = await getDeliverableAttachmentForDownload({
    jobId,
    submissionId,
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

export async function requestRevisionController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const input = requestRevisionSchema.parse(req.body);
  const result = await requestRevision({ jobId, auth: req.auth, input });
  res.status(200).json(result);
}

export async function approveFinalDeliveryController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const job = await approveFinalDelivery({ jobId, auth: req.auth });
  res.status(200).json({ job });
}

export async function initiateCancellationController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const input = initiateCancellationSchema.parse(req.body);
  const cancellation = await initiateCancellation({ jobId, auth: req.auth, input });
  res.status(201).json({ cancellation });
}

export async function acceptCancellationController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const cancellationId =
    typeof req.params.cancellationId === "string" ? req.params.cancellationId : "";
  if (!jobId || !cancellationId) {
    throw new AppError(400, "INVALID_PARAMS", "Job ID and cancellation ID are required");
  }

  const result = await acceptCancellation({ jobId, cancellationId, auth: req.auth });
  res.status(200).json(result);
}

export async function rejectCancellationController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const cancellationId =
    typeof req.params.cancellationId === "string" ? req.params.cancellationId : "";
  if (!jobId || !cancellationId) {
    throw new AppError(400, "INVALID_PARAMS", "Job ID and cancellation ID are required");
  }

  const result = await rejectCancellation({ jobId, cancellationId, auth: req.auth });
  res.status(200).json(result);
}

export async function listJobActivitiesController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const query = listJobActivitiesQuerySchema.parse(req.query);
  const result = await listJobActivities({ jobId, auth: req.auth, query });
  res.status(200).json(result);
}

export async function submitJobReviewController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const input = createJobReviewSchema.parse(req.body);
  const review = await submitJobReview({ jobId, auth: req.auth, input });
  res.status(201).json({ review });
}

export async function listJobReviewsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }

  const result = await listJobReviews({ jobId, auth: req.auth });
  res.status(200).json(result);
}

export async function markReadyForHandoverController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }
  const input = readyForHandoverSchema.parse(req.body);
  const job = await markReadyForHandover({ jobId, auth: req.auth, note: input?.note });
  res.status(200).json({ job });
}

export async function scheduleHandoverController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }
  const input = scheduleHandoverSchema.parse(req.body);
  const job = await scheduleHandover({ jobId, auth: req.auth, input });
  res.status(200).json({ job });
}

export async function confirmHandoverController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }
  const input = confirmHandoverSchema.parse(req.body);
  const result = await confirmHandoverAndPayment({ jobId, auth: req.auth, input });
  res.status(200).json(result);
}

export async function proposeAmendmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId) {
    throw new AppError(400, "INVALID_JOB_ID", "Job ID is required");
  }
  const input = proposeAmendmentSchema.parse(req.body);
  const amendment = await proposeAgreementAmendment({ jobId, auth: req.auth, input });
  res.status(201).json({ amendment });
}

export async function respondAmendmentController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const amendmentId = typeof req.params.amendmentId === "string" ? req.params.amendmentId : "";
  if (!jobId || !amendmentId) {
    throw new AppError(400, "INVALID_PARAMS", "Job ID and amendment ID are required");
  }
  const input = respondAmendmentSchema.parse(req.body);
  const result = await respondAgreementAmendment({
    jobId,
    amendmentId,
    auth: req.auth,
    input,
  });
  res.status(200).json(result);
}
