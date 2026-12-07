import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  createBidController,
  getPublicBiddingInsightsController,
  getRequestBidsInsightsController,
  listRequestBidsController,
} from "../bids/bids.controller.js";
import {
  browseAssignmentsController,
  createAssignmentController,
  deleteAssignmentController,
  downloadAttachmentController,
  getAssignmentController,
  myAssignmentsController,
  updateAssignmentBudgetController,
  updateAssignmentController,
} from "./assignments.controller.js";

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.attachmentMaxBytes,
    files: env.attachmentMaxCount,
  },
});

export const assignmentsRouter: Router = Router();

assignmentsRouter.use(requireAuth, requireVerifiedEmail);

assignmentsRouter.get("/", browseAssignmentsController);
assignmentsRouter.get("/me", myAssignmentsController);
assignmentsRouter.post(
  "/",
  requireVerifiedEmail,
  attachmentUpload.array("attachments", env.attachmentMaxCount),
  createAssignmentController,
);
assignmentsRouter.get("/:id", getAssignmentController);
assignmentsRouter.get("/:requestId/bids", listRequestBidsController);
assignmentsRouter.get("/:requestId/bids/insights", getRequestBidsInsightsController);
assignmentsRouter.get("/:requestId/bidding-insights", getPublicBiddingInsightsController);
assignmentsRouter.post("/:requestId/bids", requireVerifiedEmail, createBidController);
assignmentsRouter.patch("/:id/budget", requireVerifiedEmail, updateAssignmentBudgetController);
assignmentsRouter.patch(
  "/:id",
  requireVerifiedEmail,
  attachmentUpload.array("attachments", env.attachmentMaxCount),
  updateAssignmentController,
);
assignmentsRouter.delete("/:id", requireVerifiedEmail, deleteAssignmentController);
assignmentsRouter.get("/:id/attachments/:attachmentId", downloadAttachmentController);
