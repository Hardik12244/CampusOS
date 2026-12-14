import { Router } from "express";
import { authenticate, requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { agreementsRouter } from "../modules/agreements/agreements.routes.js";
import { assignmentsRouter } from "../modules/assignments/assignments.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { getPublicBiddingInsightsController } from "../modules/bids/bids.controller.js";
import { bidsRouter } from "../modules/bids/bids.routes.js";
import { collegesRouter } from "../modules/colleges/colleges.routes.js";
import { disputesRouter, reportsRouter } from "../modules/disputes/disputes.routes.js";
import { jobsRouter } from "../modules/jobs/jobs.routes.js";
import { messagingRouter } from "../modules/messaging/messaging.routes.js";
import { monetisationRouter } from "../modules/monetisation/monetisation.routes.js";
import { notificationsRouter } from "../modules/notifications/notifications.routes.js";
import { profilesRouter } from "../modules/profiles/profiles.routes.js";
import { healthRouter } from "./health.js";

export const apiRouter: Router = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/colleges", collegesRouter);
apiRouter.use("/monetisation", authenticate, monetisationRouter);
apiRouter.use("/profiles", authenticate, profilesRouter);
apiRouter.use("/admin", authenticate, adminRouter);
apiRouter.use("/assignment-requests", authenticate, assignmentsRouter);
apiRouter.get(
  "/assignments/:requestId/bidding-insights",
  authenticate,
  requireAuth,
  requireVerifiedEmail,
  getPublicBiddingInsightsController,
);
apiRouter.use("/bids", authenticate, bidsRouter);
apiRouter.use("/agreements", authenticate, agreementsRouter);
apiRouter.use("/jobs", authenticate, jobsRouter);
apiRouter.use("/messages", authenticate, messagingRouter);
apiRouter.use("/notifications", authenticate, notificationsRouter);
apiRouter.use("/disputes", authenticate, disputesRouter);
apiRouter.use("/reports", authenticate, reportsRouter);
