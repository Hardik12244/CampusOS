import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import { getAgreementController, getMyAgreementsController } from "./agreements.controller.js";

export const agreementsRouter: Router = Router();

agreementsRouter.use(requireAuth, requireVerifiedEmail);

agreementsRouter.get("/me", getMyAgreementsController);
agreementsRouter.get("/:agreementId", getAgreementController);
