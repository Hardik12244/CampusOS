import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  acceptCancellationController,
  approveFinalDeliveryController,
  confirmHandoverController,
  downloadDeliverableAttachmentController,
  getJobDetailsController,
  initiateCancellationController,
  listJobActivitiesController,
  listJobReviewsController,
  listJobSubmissionsController,
  listMyJobsController,
  markReadyForHandoverController,
  proposeAmendmentController,
  rejectCancellationController,
  requestRevisionController,
  respondAmendmentController,
  scheduleHandoverController,
  startWorkController,
  submitDeliverableController,
  submitJobReviewController,
} from "./jobs.controller.js";

const deliverableUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.attachmentMaxBytes,
    files: env.attachmentMaxCount,
  },
});

export const jobsRouter: Router = Router();

jobsRouter.use(requireAuth, requireVerifiedEmail);

jobsRouter.get("/", listMyJobsController);
jobsRouter.get("/:jobId", getJobDetailsController);
jobsRouter.post("/:jobId/start", startWorkController);
jobsRouter.post(
  "/:jobId/submissions",
  deliverableUpload.array("attachments", env.attachmentMaxCount),
  submitDeliverableController,
);
jobsRouter.get("/:jobId/submissions", listJobSubmissionsController);
jobsRouter.get(
  "/:jobId/submissions/:submissionId/attachments/:attachmentId",
  downloadDeliverableAttachmentController,
);
jobsRouter.post("/:jobId/request-revision", requestRevisionController);
jobsRouter.post("/:jobId/approve", approveFinalDeliveryController);
jobsRouter.post("/:jobId/ready-for-handover", markReadyForHandoverController);
jobsRouter.post("/:jobId/handover", scheduleHandoverController);
jobsRouter.post("/:jobId/confirm-handover", confirmHandoverController);
jobsRouter.post("/:jobId/amendments", proposeAmendmentController);
jobsRouter.post("/:jobId/amendments/:amendmentId/respond", respondAmendmentController);
jobsRouter.post("/:jobId/cancellations", initiateCancellationController);
jobsRouter.post("/:jobId/cancellations/:cancellationId/accept", acceptCancellationController);
jobsRouter.post("/:jobId/cancellations/:cancellationId/reject", rejectCancellationController);
jobsRouter.get("/:jobId/activities", listJobActivitiesController);
jobsRouter.post("/:jobId/reviews", submitJobReviewController);
jobsRouter.get("/:jobId/reviews", listJobReviewsController);
