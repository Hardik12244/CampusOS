import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { agreementsRouter } from "../modules/agreements/agreements.routes.js";
import { assignmentsRouter } from "../modules/assignments/assignments.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { bidsRouter } from "../modules/bids/bids.routes.js";
import { collegesRouter } from "../modules/colleges/colleges.routes.js";
import { jobsRouter } from "../modules/jobs/jobs.routes.js";
import { messagingRouter } from "../modules/messaging/messaging.routes.js";
import { notificationsRouter } from "../modules/notifications/notifications.routes.js";
import { profilesRouter } from "../modules/profiles/profiles.routes.js";
import { healthRouter } from "./health.js";

export const apiRouter: Router = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/colleges", collegesRouter);
apiRouter.use("/profiles", profilesRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/assignment-requests", assignmentsRouter);
apiRouter.use("/bids", bidsRouter);
apiRouter.use("/agreements", agreementsRouter);
apiRouter.use("/jobs", jobsRouter);
apiRouter.use("/messages", messagingRouter);
apiRouter.use("/notifications", notificationsRouter);
