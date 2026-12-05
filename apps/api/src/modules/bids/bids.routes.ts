import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  acceptBidController,
  getMyBidsController,
  rejectBidController,
  updateBidController,
  withdrawBidController,
} from "./bids.controller.js";

export const bidsRouter: Router = Router();

bidsRouter.use(requireAuth, requireVerifiedEmail);

bidsRouter.get("/me", getMyBidsController);
bidsRouter.patch("/:bidId", updateBidController);
bidsRouter.post("/:bidId/withdraw", withdrawBidController);
bidsRouter.post("/:bidId/reject", rejectBidController);
bidsRouter.post("/:bidId/accept", acceptBidController);
