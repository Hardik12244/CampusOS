import crypto from "node:crypto";
import type {
  CreateOrderRequest,
  CreateVendorRequest,
  CreateVendorResponse,
  OrderCreateRefundRequest,
  OrderEntity,
  PaymentEntity,
  RefundEntity,
  SplitAfterPaymentRequest,
  SplitAfterPaymentResponse,
  SplitOrderReconSuccessResponse,
  UpdateVendorRequest,
  UpdateVendorResponse,
  VendorEntity,
} from "cashfree-pg";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import type {
  CashfreeGateway,
  SandboxEasySplitStatusResponse,
  SandboxSettlementSimResponse,
  SandboxSettlementSimStatus,
} from "./cashfree.client.js";

function assertMockAllowed(): void {
  if (env.nodeEnv === "production") {
    throw new AppError(
      403,
      "MOCK_FORBIDDEN_IN_PRODUCTION",
      "Demo/mock payment simulation is permanently disabled in production",
    );
  }
  if (env.paymentMode !== "mock") {
    throw new AppError(
      409,
      "MOCK_MODE_NOT_ACTIVE",
      "Mock payment simulation is only available when PAYMENT_MODE=mock",
    );
  }
}

/**
 * Deterministic in-process mock payment gateway for local demos & automated tests.
 * Never makes outbound network calls to Cashfree or moves real money.
 */
class MockPaymentGateway implements CashfreeGateway {
  isConfigured(): boolean {
    return env.nodeEnv !== "production" && env.paymentMode === "mock";
  }

  verifyWebhookSignature(): boolean {
    return false;
  }

  enableSandboxEasySplit(): Promise<SandboxEasySplitStatusResponse> {
    assertMockAllowed();
    return Promise.resolve({
      status: "SIMULATED_OK",
      mode: "MOCK",
      message: "DEMO MODE: Easy Split simulation enabled locally (no Cashfree API call).",
    });
  }

  getSandboxEasySplitStatus(): Promise<SandboxEasySplitStatusResponse> {
    assertMockAllowed();
    return Promise.resolve({
      status: "SIMULATED_ACTIVE",
      mode: "MOCK",
      message: "DEMO MODE: Local mock Easy Split simulator is active.",
    });
  }

  createVendor(
    request: CreateVendorRequest,
  ): Promise<CreateVendorResponse & Record<string, unknown>> {
    assertMockAllowed();
    const vpa = (request.upi?.vpa ?? "").toLowerCase();
    const status = vpa.startsWith("reject")
      ? "BLOCKED"
      : vpa.startsWith("pending")
        ? "PENDING"
        : vpa.startsWith("action")
          ? "ACTION_REQUIRED"
          : (request.status ?? "ACTIVE");
    return Promise.resolve({
      vendor_id: request.vendor_id,
      status,
      email: request.email,
      name: request.name,
      simulated: true,
    });
  }

  updateVendor(
    vendorId: string,
    request: UpdateVendorRequest,
  ): Promise<UpdateVendorResponse & Record<string, unknown>> {
    assertMockAllowed();
    const firstUpi = Array.isArray(request.upi) ? request.upi[0]?.vpa?.toLowerCase() : "";
    const status = firstUpi?.startsWith("reject")
      ? "BLOCKED"
      : firstUpi?.startsWith("pending")
        ? "PENDING"
        : firstUpi?.startsWith("action")
          ? "ACTION_REQUIRED"
          : (request.status ?? "ACTIVE");
    return Promise.resolve({
      vendor_id: vendorId,
      status,
      email: request.email,
      simulated: true,
    });
  }

  fetchVendor(vendorId: string): Promise<VendorEntity & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      vendor_id: vendorId,
      status: "ACTIVE",
      simulated: true,
    });
  }

  createOrder(request: CreateOrderRequest): Promise<OrderEntity & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      cf_order_id: `mock_ord_${request.order_id}`,
      order_id: request.order_id,
      order_amount: request.order_amount,
      order_currency: request.order_currency,
      order_status: "ACTIVE",
      payment_session_id: `mock_session_${request.order_id}_${crypto.randomBytes(3).toString("hex")}`,
      simulated: true,
    });
  }

  fetchOrder(orderId: string): Promise<OrderEntity & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      cf_order_id: `mock_ord_${orderId}`,
      order_id: orderId,
      order_currency: "INR",
      order_status: "ACTIVE",
      simulated: true,
    });
  }

  fetchOrderPayments(): Promise<PaymentEntity[]> {
    assertMockAllowed();
    return Promise.resolve([]);
  }

  splitOrderAfterPayment(
    orderId: string,
    _request: SplitAfterPaymentRequest,
  ): Promise<SplitAfterPaymentResponse & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      status: "SIMULATED_SUCCESS",
      order_id: orderId,
      message: "DEMO MODE: Split recorded locally (simulated).",
      simulated: true,
    });
  }

  fetchSplitOrderRecon(
    orderId: string,
  ): Promise<SplitOrderReconSuccessResponse & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      settlement: {
        entity: "settlement",
        order_id: orderId,
      },
      vendors: [],
      simulated: true,
    });
  }

  simulateVendorSettlement(params: {
    merchantOrderIds: string[];
    status: SandboxSettlementSimStatus;
  }): Promise<SandboxSettlementSimResponse> {
    assertMockAllowed();
    return Promise.resolve({
      status: "SIMULATED_OK",
      mode: "MOCK",
      message: `DEMO MODE: Simulated ${params.status} for ${params.merchantOrderIds.join(", ")}`,
    });
  }

  createRefund(
    orderId: string,
    request: OrderCreateRefundRequest,
  ): Promise<RefundEntity & Record<string, unknown>> {
    assertMockAllowed();
    const note = (request.refund_note ?? "").toUpperCase();
    const refundStatus: NonNullable<RefundEntity["refund_status"]> =
      note === "SUCCESS"
        ? "SUCCESS"
        : note === "FAILED"
          ? "CANCELLED"
          : note === "ACTIVE" || note === "PENDING"
            ? "PENDING"
            : "SUCCESS";
    return Promise.resolve({
      cf_refund_id: `mock_ref_${request.refund_id}`,
      refund_id: request.refund_id,
      order_id: orderId,
      refund_amount: request.refund_amount,
      refund_status: refundStatus,
      refund_arn: refundStatus === "SUCCESS" ? `MOCKARN${Date.now()}` : undefined,
      simulated: true,
    });
  }

  fetchRefund(orderId: string, refundId: string): Promise<RefundEntity & Record<string, unknown>> {
    assertMockAllowed();
    return Promise.resolve({
      cf_refund_id: `mock_ref_${refundId}`,
      refund_id: refundId,
      order_id: orderId,
      refund_status: "PENDING",
      simulated: true,
    });
  }
}

export const mockPaymentGateway = new MockPaymentGateway();
