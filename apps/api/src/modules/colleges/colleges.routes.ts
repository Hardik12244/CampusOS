import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import {
  getCollegeController,
  getVerificationOptionsController,
  listCollegesController,
  myMembershipsController,
  selectCollegeController,
} from "./colleges.controller.js";

export const collegesRouter: Router = Router();

collegesRouter.get("/", listCollegesController);
collegesRouter.get("/memberships/me", requireAuth, myMembershipsController);
collegesRouter.post("/select", requireAuth, selectCollegeController);
collegesRouter.get("/:id/verification-options", getVerificationOptionsController);
collegesRouter.get("/:slug", getCollegeController);
