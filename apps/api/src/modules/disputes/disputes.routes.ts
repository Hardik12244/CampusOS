import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  createJobDisputeController,
  createModerationReportController,
  downloadDisputeEvidenceController,
  listJobDisputesController,
  respondToDisputeController,
} from "./disputes.controller.js";

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.attachmentMaxBytes,
    files: env.attachmentMaxCount,
  },
});

export const disputesRouter: Router = Router();
export const reportsRouter: Router = Router();

disputesRouter.use(requireAuth, requireVerifiedEmail);
disputesRouter.get("/jobs/:jobId", listJobDisputesController);
disputesRouter.post(
  "/jobs/:jobId",
  evidenceUpload.array("evidence", env.attachmentMaxCount),
  createJobDisputeController,
);
disputesRouter.post(
  "/:disputeId/respond",
  evidenceUpload.array("evidence", env.attachmentMaxCount),
  respondToDisputeController,
);
disputesRouter.get("/:disputeId/evidence/:attachmentId", downloadDisputeEvidenceController);

reportsRouter.use(requireAuth, requireVerifiedEmail);
reportsRouter.post("/", createModerationReportController);
