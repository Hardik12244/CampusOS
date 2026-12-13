import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import {
  createJobOrderSchema,
  createRefundSchema,
  jobIdParamSchema,
  mockOrderSimulationSchema,
  mockVendorSimulationSchema,
  orderIdParamSchema,
  refundParamsSchema,
  simulateSettlementSchema,
  upsertVendorAccountSchema,
} from "./payments.schemas.js";
import {
  createJobPaymentOrder,
  createOrderRefund,
  enableSandboxEasySplitForTesting,
  fetchSandboxEasySplitStatus,
  getCashfreeSandboxStatus,
  getJobPaymentOverview,
  getMyEarningsSummary,
  getMyPayoutAccount,
  processCashfreeWebhook,
  simulateMockOrderAction,
  simulateMockVendorStatus,
  simulateSandboxVendorSettlement,
  syncMyPayoutAccount,
  syncOrderRefundStatus,
  syncOrderSplitStatus,
  triggerOrderSplit,
  upsertMyPayoutAccount,
  verifyJobPaymentOrder,
} from "./payments.service.js";

export function getSandboxStatusController(_req: Request, res: Response): void {
  res.json(getCashfreeSandboxStatus());
}

export async function enableSandboxEasySplitController(
  _req: Request,
  res: Response,
): Promise<void> {
  const result = await enableSandboxEasySplitForTesting();
  res.json(result);
}

export async function getSandboxEasySplitStatusController(
  _req: Request,
  res: Response,
): Promise<void> {
  const result = await fetchSandboxEasySplitStatus();
  res.json(result);
}

export async function getMyPayoutAccountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const result = await getMyPayoutAccount(req.auth.user.id);
  res.json(result);
}

export async function upsertMyPayoutAccountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const input = upsertVendorAccountSchema.parse(req.body);
  const result = await upsertMyPayoutAccount({ auth: req.auth, input });
  res.json(result);
}

export async function syncMyPayoutAccountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const result = await syncMyPayoutAccount(req.auth.user.id);
  res.json(result);
}

export async function getMyEarningsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const result = await getMyEarningsSummary(req.auth.user.id);
  res.json(result);
}

export async function getJobPaymentOverviewController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = jobIdParamSchema.parse(req.params);
  const result = await getJobPaymentOverview({ jobId, auth: req.auth });
  res.json(result);
}

export async function createJobPaymentOrderController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = jobIdParamSchema.parse(req.params);
  const input = createJobOrderSchema.parse(req.body ?? {});
  const result = await createJobPaymentOrder({ jobId, auth: req.auth, input });
  res.status(result.reused ? 200 : 201).json(result);
}

export async function verifyJobPaymentOrderController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const result = await verifyJobPaymentOrder({ orderId, auth: req.auth });
  res.json(result);
}

export async function triggerOrderSplitController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const result = await triggerOrderSplit({ orderId, auth: req.auth });
  res.json(result);
}

export async function syncOrderSplitStatusController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const result = await syncOrderSplitStatus({ orderId, auth: req.auth });
  res.json(result);
}

export async function simulateVendorSettlementController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const { status } = simulateSettlementSchema.parse(req.body);
  const result = await simulateSandboxVendorSettlement({ orderId, auth: req.auth, status });
  res.json(result);
}

export async function createOrderRefundController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const input = createRefundSchema.parse(req.body);
  const result = await createOrderRefund({ orderId, auth: req.auth, input });
  res.status(201).json(result);
}

export async function syncOrderRefundController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId, refundId } = refundParamsSchema.parse(req.params);
  const result = await syncOrderRefundStatus({ orderId, refundId, auth: req.auth });
  res.json(result);
}

export async function simulateMockVendorStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const input = mockVendorSimulationSchema.parse(req.body);
  const result = await simulateMockVendorStatus({
    userId: req.auth.user.id,
    input,
  });
  res.json(result);
}

export async function simulateMockOrderActionController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const input = mockOrderSimulationSchema.parse(req.body);
  const result = await simulateMockOrderAction({
    orderId,
    auth: req.auth,
    input,
    allowParticipantInDev: true,
  });
  res.json(result);
}

export async function cashfreeWebhookController(req: Request, res: Response): Promise<void> {
  const signature = req.get("x-webhook-signature") ?? "";
  const timestamp = req.get("x-webhook-timestamp") ?? "";

  if (!signature || !timestamp) {
    throw new AppError(
      400,
      "MISSING_WEBHOOK_HEADERS",
      "Missing Cashfree webhook signature or timestamp headers",
    );
  }

  const rawBody = Buffer.isBuffer(req.body)
    ? req.body.toString("utf8")
    : typeof req.body === "string"
      ? req.body
      : "";

  if (!rawBody) {
    throw new AppError(400, "EMPTY_WEBHOOK_BODY", "Webhook body cannot be empty");
  }

  const result = await processCashfreeWebhook({
    signature,
    timestamp,
    rawBody,
  });

  res.status(200).json(result);
}
