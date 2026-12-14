import type { Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import { subscribePlanSchema, toggleRenewalSchema } from "./monetisation.schemas.js";
import {
  attemptPlanPurchaseOrUpgrade,
  getMonetisationOverview,
  getMyMonetisationState,
  toggleSubscriptionRenewal,
} from "./monetisation.service.js";

export async function getMonetisationOverviewController(_req: Request, res: Response) {
  const overview = await getMonetisationOverview();
  res.json(overview);
}

export async function getMyMonetisationController(req: Request, res: Response) {
  const userId = req.auth!.user.id;
  const state = await getMyMonetisationState(userId);
  res.json(state);
}

export async function subscribePlanController(req: Request, res: Response) {
  const parsed = subscribePlanSchema.parse(req.body);
  const result = await attemptPlanPurchaseOrUpgrade(req.auth!.user.id, parsed);
  res.status(200).json(result);
}

export async function toggleRenewalController(req: Request, res: Response) {
  const parsed = toggleRenewalSchema.parse(req.body);
  const subscription = await toggleSubscriptionRenewal(req.auth!.user.id, parsed);
  res.json({ subscription });
}

export const monetisationAuthGuards = [requireAuth, requireVerifiedEmail];
export const planIdParamSchema = z.object({ planId: z.string().trim().min(1) });
