import type { Request, Response } from "express";
import { resolveActiveCollege } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { myAgreementsQuerySchema } from "./agreements.schemas.js";
import { getAgreementById, getMyAgreements } from "./agreements.service.js";

export async function getMyAgreementsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const query = myAgreementsQuerySchema.parse(req.query);

  const result = await getMyAgreements({
    auth: req.auth,
    collegeId: activeCollege.collegeId,
    query,
  });

  res.status(200).json(result);
}

export async function getAgreementController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const agreementId = typeof req.params.agreementId === "string" ? req.params.agreementId : "";
  if (!agreementId) {
    throw new AppError(400, "INVALID_AGREEMENT_ID", "Agreement ID is required");
  }

  const agreement = await getAgreementById({
    agreementId,
    auth: req.auth,
  });

  res.status(200).json({ agreement });
}
