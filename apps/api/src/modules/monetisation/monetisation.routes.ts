import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  getMonetisationOverviewController,
  getMyMonetisationController,
  subscribePlanController,
  toggleRenewalController,
} from "./monetisation.controller.js";

export const monetisationRouter: Router = Router();

monetisationRouter.get("/overview", getMonetisationOverviewController);
monetisationRouter.get("/me", requireAuth, requireVerifiedEmail, getMyMonetisationController);
monetisationRouter.post("/subscribe", requireAuth, requireVerifiedEmail, subscribePlanController);
monetisationRouter.patch(
  "/subscriptions/renewal",
  requireAuth,
  requireVerifiedEmail,
  toggleRenewalController,
);
