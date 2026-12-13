import crypto from "node:crypto";
import {
  CFEnvironment,
  Cashfree,
  type CreateOrderRequest,
  type CreateVendorRequest,
  type CreateVendorResponse,
  type OrderCreateRefundRequest,
  type OrderEntity,
  type PaymentEntity,
  type RefundEntity,
  type SplitAfterPaymentRequest,
  type SplitAfterPaymentResponse,
  type SplitOrderReconSuccessResponse,
  type UpdateVendorRequest,
  type UpdateVendorResponse,
  type VendorEntity,
} from "cashfree-pg";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import { mockPaymentGateway } from "./mock.gateway.js";

export type SandboxSettlementSimStatus = "INITIATED" | "SUCCESS" | "FAILED";

export interface SandboxEasySplitStatusResponse {
  status?: string;
  message?: string;
  [key: string]: unknown;
}

export interface SandboxSettlementSimResponse {
  status?: string;
  message?: string;
  [key: string]: unknown;
}

export interface CashfreeGateway {
  isConfigured(): boolean;
  verifyWebhookSignature(params: {
    signature: string;
    rawBody: string;
    timestamp: string;
  }): boolean;
  enableSandboxEasySplit(): Promise<SandboxEasySplitStatusResponse>;
  getSandboxEasySplitStatus(): Promise<SandboxEasySplitStatusResponse>;
  createVendor(
    request: CreateVendorRequest,
  ): Promise<CreateVendorResponse & Record<string, unknown>>;
  updateVendor(
    vendorId: string,
    request: UpdateVendorRequest,
  ): Promise<UpdateVendorResponse & Record<string, unknown>>;
  fetchVendor(vendorId: string): Promise<VendorEntity & Record<string, unknown>>;
  createOrder(
    request: CreateOrderRequest,
    idempotencyKey?: string,
  ): Promise<OrderEntity & Record<string, unknown>>;
  fetchOrder(orderId: string): Promise<OrderEntity & Record<string, unknown>>;
  fetchOrderPayments(orderId: string): Promise<PaymentEntity[]>;
  splitOrderAfterPayment(
    orderId: string,
    request: SplitAfterPaymentRequest,
    idempotencyKey?: string,
  ): Promise<SplitAfterPaymentResponse & Record<string, unknown>>;
  fetchSplitOrderRecon(
    orderId: string,
  ): Promise<SplitOrderReconSuccessResponse & Record<string, unknown>>;
  simulateVendorSettlement(params: {
    merchantOrderIds: string[];
    status: SandboxSettlementSimStatus;
  }): Promise<SandboxSettlementSimResponse>;
  createRefund(
    orderId: string,
    request: OrderCreateRefundRequest,
    idempotencyKey?: string,
  ): Promise<RefundEntity & Record<string, unknown>>;
  fetchRefund(orderId: string, refundId: string): Promise<RefundEntity & Record<string, unknown>>;
}

const SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";

function assertSandboxOnly(): {
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  apiVersion: string;
} {
  if (env.cashfree.environment !== "sandbox" || env.cashfree.baseUrl !== SANDBOX_BASE_URL) {
    throw new AppError(
      500,
      "CASHFREE_SANDBOX_ONLY",
      "Only Cashfree Sandbox mode and endpoints are permitted in this environment",
    );
  }

  if (!env.cashfree.clientId || !env.cashfree.clientSecret) {
    throw new AppError(
      503,
      "CASHFREE_NOT_CONFIGURED",
      "Cashfree Sandbox credentials are not configured. Set CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET in the backend .env file.",
    );
  }

  return {
    clientId: env.cashfree.clientId,
    clientSecret: env.cashfree.clientSecret,
    webhookSecret: env.cashfree.webhookSecret ?? env.cashfree.clientSecret,
    apiVersion: env.cashfree.apiVersion,
  };
}

function extractCashfreeError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const maybeAxios = error as {
    response?: { status?: number; data?: { message?: string; code?: string; type?: string } };
    message?: string;
  };
  const upstreamStatus = maybeAxios?.response?.status;
  const upstreamMsg = maybeAxios?.response?.data?.message || maybeAxios?.message || fallbackMessage;
  const status = upstreamStatus && upstreamStatus >= 400 && upstreamStatus < 500 ? 400 : 502;

  return new AppError(status, "CASHFREE_GATEWAY_ERROR", `Cashfree Sandbox error: ${upstreamMsg}`);
}

class CashfreeSandboxGateway implements CashfreeGateway {
  private sdkInstance: Cashfree | null = null;
  private sdkCredKey = "";

  private getSdk(): Cashfree {
    const creds = assertSandboxOnly();
    const key = `${creds.clientId}:${creds.apiVersion}`;
    if (!this.sdkInstance || this.sdkCredKey !== key) {
      const sdk = new Cashfree(CFEnvironment.SANDBOX, creds.clientId, creds.clientSecret);
      sdk.XApiVersion = creds.apiVersion;
      this.sdkInstance = sdk;
      this.sdkCredKey = key;
    }
    return this.sdkInstance;
  }

  private async sandboxFetch<T>(
    method: "GET" | "POST",
    pathname: string,
    body?: unknown,
  ): Promise<T> {
    const creds = assertSandboxOnly();
    const cleanPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
    const url = `${SANDBOX_BASE_URL}${cleanPath}`;

    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-client-id": creds.clientId,
        "x-client-secret": creds.clientSecret,
        "x-api-version": creds.apiVersion,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const rawText = await response.text();
    let parsed: Record<string, unknown> = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = { message: rawText };
      }
    }

    if (!response.ok) {
      const msg =
        typeof parsed.message === "string"
          ? parsed.message
          : `Sandbox API request failed (${response.status})`;
      throw new AppError(
        response.status >= 400 && response.status < 500 ? 400 : 502,
        "CASHFREE_GATEWAY_ERROR",
        `Cashfree Sandbox error: ${msg}`,
      );
    }

    return parsed as T;
  }

  isConfigured(): boolean {
    return env.cashfree.enabled;
  }

  verifyWebhookSignature(params: {
    signature: string;
    rawBody: string;
    timestamp: string;
  }): boolean {
    const secret = env.cashfree.webhookSecret;
    if (!secret || !params.signature || !params.timestamp) {
      return false;
    }

    const signedPayload = `${params.timestamp}${params.rawBody}`;
    const expectedBase64 = crypto
      .createHmac("sha256", secret)
      .update(signedPayload, "utf8")
      .digest("base64");

    const expectedBuf = Buffer.from(expectedBase64, "utf8");
    const actualBuf = Buffer.from(params.signature.trim(), "utf8");
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  async enableSandboxEasySplit(): Promise<SandboxEasySplitStatusResponse> {
    try {
      return await this.sandboxFetch<SandboxEasySplitStatusResponse>(
        "POST",
        "/simulate/easy-split/enable",
        {},
      );
    } catch (error) {
      throw extractCashfreeError(error, "Could not enable Easy Split in Cashfree Sandbox");
    }
  }

  async getSandboxEasySplitStatus(): Promise<SandboxEasySplitStatusResponse> {
    try {
      return await this.sandboxFetch<SandboxEasySplitStatusResponse>(
        "GET",
        "/simulate/easy-split/status",
      );
    } catch (error) {
      throw extractCashfreeError(error, "Could not fetch Easy Split status from Cashfree Sandbox");
    }
  }

  async createVendor(
    request: CreateVendorRequest,
  ): Promise<CreateVendorResponse & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGESCreateVendors(undefined, undefined, request);
      return response.data as CreateVendorResponse & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not register vendor with Cashfree Easy Split");
    }
  }

  async updateVendor(
    vendorId: string,
    request: UpdateVendorRequest,
  ): Promise<UpdateVendorResponse & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGESUpdateVendors(vendorId, undefined, undefined, request);
      return response.data as UpdateVendorResponse & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not update vendor in Cashfree Easy Split");
    }
  }

  async fetchVendor(vendorId: string): Promise<VendorEntity & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGESFetchVendors(vendorId);
      return response.data as VendorEntity & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not fetch vendor details from Cashfree Easy Split");
    }
  }

  async createOrder(
    request: CreateOrderRequest,
    idempotencyKey?: string,
  ): Promise<OrderEntity & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGCreateOrder(request, undefined, idempotencyKey);
      return response.data as OrderEntity & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not create order in Cashfree Sandbox");
    }
  }

  async fetchOrder(orderId: string): Promise<OrderEntity & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGFetchOrder(orderId);
      return response.data as OrderEntity & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not fetch order from Cashfree Sandbox");
    }
  }

  async fetchOrderPayments(orderId: string): Promise<PaymentEntity[]> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGOrderFetchPayments(orderId);
      return response.data ?? [];
    } catch (error) {
      throw extractCashfreeError(error, "Could not fetch order payments from Cashfree Sandbox");
    }
  }

  async splitOrderAfterPayment(
    orderId: string,
    request: SplitAfterPaymentRequest,
    idempotencyKey?: string,
  ): Promise<SplitAfterPaymentResponse & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGOrderSplitAfterPayment(
        orderId,
        undefined,
        idempotencyKey,
        request,
      );
      return response.data as SplitAfterPaymentResponse & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not split order in Cashfree Easy Split");
    }
  }

  async fetchSplitOrderRecon(
    orderId: string,
  ): Promise<SplitOrderReconSuccessResponse & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGSplitOrderRecon(orderId);
      return response.data as SplitOrderReconSuccessResponse & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(
        error,
        "Could not fetch split and settlement status from Cashfree Easy Split",
      );
    }
  }

  async simulateVendorSettlement(params: {
    merchantOrderIds: string[];
    status: SandboxSettlementSimStatus;
  }): Promise<SandboxSettlementSimResponse> {
    try {
      return await this.sandboxFetch<SandboxSettlementSimResponse>(
        "POST",
        "/simulate/settlement/vendor",
        {
          merchant_order_ids: params.merchantOrderIds,
          status: params.status,
        },
      );
    } catch (error) {
      throw extractCashfreeError(error, "Could not simulate vendor settlement in Cashfree Sandbox");
    }
  }

  async createRefund(
    orderId: string,
    request: OrderCreateRefundRequest,
    idempotencyKey?: string,
  ): Promise<RefundEntity & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGOrderCreateRefund(orderId, request, undefined, idempotencyKey);
      return response.data as RefundEntity & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not create refund in Cashfree Sandbox");
    }
  }

  async fetchRefund(
    orderId: string,
    refundId: string,
  ): Promise<RefundEntity & Record<string, unknown>> {
    try {
      const sdk = this.getSdk();
      const response = await sdk.PGOrderFetchRefund(orderId, refundId);
      return response.data as RefundEntity & Record<string, unknown>;
    } catch (error) {
      throw extractCashfreeError(error, "Could not fetch refund status from Cashfree Sandbox");
    }
  }
}

const defaultGateway = new CashfreeSandboxGateway();
let testGatewayOverride: CashfreeGateway | null = null;

export function getCashfreeGateway(): CashfreeGateway {
  if (testGatewayOverride) {
    return testGatewayOverride;
  }
  return env.paymentMode === "mock" ? mockPaymentGateway : defaultGateway;
}

/**
 * Allows automated tests to swap in a mock Cashfree Sandbox gateway cleanly.
 */
export function setCashfreeGatewayForTesting(gateway: CashfreeGateway | null): void {
  testGatewayOverride = gateway;
}
