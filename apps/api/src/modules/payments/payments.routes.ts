import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  createJobPaymentOrderController,
  createOrderRefundController,
  enableSandboxEasySplitController,
  getJobPaymentOverviewController,
  getMyEarningsController,
  getMyPayoutAccountController,
  getSandboxEasySplitStatusController,
  getSandboxStatusController,
  simulateMockOrderActionController,
  simulateMockVendorStatusController,
  simulateVendorSettlementController,
  syncMyPayoutAccountController,
  syncOrderRefundController,
  syncOrderSplitStatusController,
  triggerOrderSplitController,
  upsertMyPayoutAccountController,
  verifyJobPaymentOrderController,
} from "./payments.controller.js";

export const paymentsRouter: Router = Router();

paymentsRouter.use(requireAuth, requireVerifiedEmail);

paymentsRouter.get("/sandbox/status", getSandboxStatusController);
paymentsRouter.post("/sandbox/easy-split/enable", enableSandboxEasySplitController);
paymentsRouter.get("/sandbox/easy-split/status", getSandboxEasySplitStatusController);

paymentsRouter.get("/vendor", getMyPayoutAccountController);
paymentsRouter.put("/vendor", upsertMyPayoutAccountController);
paymentsRouter.post("/vendor/sync", syncMyPayoutAccountController);

paymentsRouter.get("/earnings", getMyEarningsController);

paymentsRouter.get("/jobs/:jobId", getJobPaymentOverviewController);
paymentsRouter.post("/jobs/:jobId/orders", createJobPaymentOrderController);

paymentsRouter.post("/orders/:orderId/verify", verifyJobPaymentOrderController);
paymentsRouter.post("/orders/:orderId/split", triggerOrderSplitController);
paymentsRouter.post("/orders/:orderId/sync-split", syncOrderSplitStatusController);
paymentsRouter.post("/orders/:orderId/simulate-settlement", simulateVendorSettlementController);
paymentsRouter.post("/orders/:orderId/refunds", createOrderRefundController);
paymentsRouter.post("/orders/:orderId/refunds/:refundId/sync", syncOrderRefundController);
paymentsRouter.post("/mock/vendor/simulate", simulateMockVendorStatusController);
paymentsRouter.post("/mock/orders/:orderId/simulate", simulateMockOrderActionController);
