import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { assignmentsRouter } from "../modules/assignments/assignments.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { collegesRouter } from "../modules/colleges/colleges.routes.js";
import { profilesRouter } from "../modules/profiles/profiles.routes.js";
import { healthRouter } from "./health.js";

export const apiRouter: Router = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/colleges", collegesRouter);
apiRouter.use("/profiles", profilesRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/assignment-requests", assignmentsRouter);
