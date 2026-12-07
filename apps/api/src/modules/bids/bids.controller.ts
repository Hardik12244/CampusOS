import type { Request, Response } from "express";
import { resolveActiveCollege } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  biddingInsightsQuerySchema,
  createBidSchema,
  listRequestBidsQuerySchema,
  myBidsQuerySchema,
  updateBidSchema,
} from "./bids.schemas.js";
import {
  acceptBid,
  createBidForRequest,
  getMySubmittedBids,
  getPublicBiddingInsights,
  getRequestBidsInsights,
  listBidsForRequest,
  rejectBid,
  updateBid,
  withdrawBid,
} from "./bids.service.js";

export async function createBidController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.requestId === "string" ? req.params.requestId : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const input = createBidSchema.parse(req.body);
  const bid = await createBidForRequest({
    requestId,
    auth: req.auth,
    input,
  });

  res.status(201).json({ bid });
}

export async function listRequestBidsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.requestId === "string" ? req.params.requestId : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const query = listRequestBidsQuerySchema.parse(req.query);
  const result = await listBidsForRequest({
    requestId,
    auth: req.auth,
    query,
  });

  res.status(200).json(result);
}

export async function getRequestBidsInsightsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.requestId === "string" ? req.params.requestId : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const result = await getRequestBidsInsights({
    requestId,
    auth: req.auth,
  });

  res.status(200).json(result);
}

export async function getPublicBiddingInsightsController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const requestId = typeof req.params.requestId === "string" ? req.params.requestId : "";
  if (!requestId) {
    throw new AppError(400, "INVALID_REQUEST_ID", "Assignment request ID is required");
  }

  const query = biddingInsightsQuerySchema.parse(req.query);
  const result = await getPublicBiddingInsights({
    requestId,
    auth: req.auth,
    query,
  });

  res.status(200).json(result);
}

export async function getMyBidsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const activeCollege = resolveActiveCollege(req);
  const query = myBidsQuerySchema.parse(req.query);
  const result = await getMySubmittedBids({
    auth: req.auth,
    collegeId: activeCollege.collegeId,
    query,
  });

  res.status(200).json(result);
}

export async function updateBidController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const bidId = typeof req.params.bidId === "string" ? req.params.bidId : "";
  if (!bidId) {
    throw new AppError(400, "INVALID_BID_ID", "Bid ID is required");
  }

  const input = updateBidSchema.parse(req.body);
  const bid = await updateBid({
    bidId,
    auth: req.auth,
    input,
  });

  res.status(200).json({ bid });
}

export async function withdrawBidController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const bidId = typeof req.params.bidId === "string" ? req.params.bidId : "";
  if (!bidId) {
    throw new AppError(400, "INVALID_BID_ID", "Bid ID is required");
  }

  const bid = await withdrawBid({
    bidId,
    auth: req.auth,
  });

  res.status(200).json({ bid });
}

export async function rejectBidController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const bidId = typeof req.params.bidId === "string" ? req.params.bidId : "";
  if (!bidId) {
    throw new AppError(400, "INVALID_BID_ID", "Bid ID is required");
  }

  const bid = await rejectBid({
    bidId,
    auth: req.auth,
  });

  res.status(200).json({ bid });
}

export async function acceptBidController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const bidId = typeof req.params.bidId === "string" ? req.params.bidId : "";
  if (!bidId) {
    throw new AppError(400, "INVALID_BID_ID", "Bid ID is required");
  }

  const result = await acceptBid({
    bidId,
    auth: req.auth,
  });

  res.status(200).json(result);
}
