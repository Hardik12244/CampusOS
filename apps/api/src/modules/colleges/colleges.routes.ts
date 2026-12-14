import { Router } from "express";
import { authenticate, requireAuth } from "../../middleware/auth.js";
import {
  changeCollegeController,
  getCollegeController,
  getVerificationOptionsController,
  listCollegesController,
  myMembershipsController,
  reportMembershipController,
  selectCollegeController,
} from "./colleges.controller.js";

export const collegesRouter: Router = Router();

collegesRouter.get("/", listCollegesController);
collegesRouter.get("/memberships/me", authenticate, requireAuth, myMembershipsController);
collegesRouter.post("/select", authenticate, requireAuth, selectCollegeController);
collegesRouter.post("/change", authenticate, requireAuth, changeCollegeController);
collegesRouter.post("/memberships/report", authenticate, requireAuth, reportMembershipController);
collegesRouter.get("/:id/verification-options", getVerificationOptionsController);
collegesRouter.get("/:slug", getCollegeController);
