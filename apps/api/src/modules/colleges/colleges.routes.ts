import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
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
collegesRouter.get("/memberships/me", requireAuth, myMembershipsController);
collegesRouter.post("/select", requireAuth, selectCollegeController);
collegesRouter.post("/change", requireAuth, changeCollegeController);
collegesRouter.post("/memberships/report", requireAuth, reportMembershipController);
collegesRouter.get("/:id/verification-options", getVerificationOptionsController);
collegesRouter.get("/:slug", getCollegeController);
