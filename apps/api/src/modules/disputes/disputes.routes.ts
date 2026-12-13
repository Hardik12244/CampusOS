import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  createJobDisputeController,
  createModerationReportController,
  listJobDisputesController,
} from "./disputes.controller.js";

export const disputesRouter: Router = Router();
export const reportsRouter: Router = Router();

disputesRouter.use(requireAuth, requireVerifiedEmail);
disputesRouter.get("/jobs/:jobId", listJobDisputesController);
disputesRouter.post("/jobs/:jobId", createJobDisputeController);

reportsRouter.use(requireAuth, requireVerifiedEmail);
reportsRouter.post("/", createModerationReportController);
