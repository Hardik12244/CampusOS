import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import type { RefundEntity } from "cashfree-pg";
import type { CashfreeGateway } from "./modules/payments/cashfree.client.js";

if (!process.env.DATABASE_URL) {
  const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, quiet: true });
  }
}

const TEST_WEBHOOK_SECRET = "cfsk_ma_test_sandbox_webhook_secret_12345";
process.env.NODE_ENV = "test";
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";
process.env.PAYMENT_MODE = "sandbox";
process.env.CASHFREE_ENV = "sandbox";
process.env.CASHFREE_SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";
process.env.CASHFREE_CLIENT_ID = "TEST_SANDBOX_CLIENT_ID";
process.env.CASHFREE_CLIENT_SECRET = TEST_WEBHOOK_SECRET;
process.env.CASHFREE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
process.env.CASHFREE_PLATFORM_FEE_BPS = "500";

const { createApp } = await import("./app.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const { setCashfreeGatewayForTesting } = await import("./modules/payments/cashfree.client.js");
const { calculateSplitAmounts, cashfreeRupeesToPaise, paiseToCashfreeRupees } =
  await import("./modules/payments/payments.math.js");
const {
  AssignmentCategory,
  PaymentStatus,
  RefundStatus,
  SplitOrderStatus,
  VendorStatus,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = Date.now().toString(36);
const DOMAIN_A = `pay-${RUN_ID}.edu.in`;
const PASSWORD = "PaymentsTestPassword123";

function extractOtpFromEmail(emailText: string): string {
  const match = emailText.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`Could not extract OTP from email: ${emailText}`);
  }
  return match[1];
}

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0]!;
}

function signCashfreeWebhook(rawBody: string, timestamp: string): string {
  return crypto
    .createHmac("sha256", TEST_WEBHOOK_SECRET)
    .update(`${timestamp}${rawBody}`, "utf8")
    .digest("base64");
}

function futureIso(hoursFromNow = 96): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

void describe("Cashfree Payments & Easy Split (Sandbox Only)", () => {
  let server: http.Server;
  let baseUrl = "";
  let collegeId = "";
  const createdUserIds: string[] = [];
  const createdWebhookKeys: string[] = [];

  let requesterCookie = "";
  let makerCookie = "";
  let outsiderCookie = "";

  // Configurable per-test mock state simulating Cashfree Sandbox responses
  let mockOrderPaymentStatus: "PENDING" | "SUCCESS" | "FAILED" = "PENDING";
  let mockOrderAmountRupees = 500;
  const mockVendorStatus = "ACTIVE";
  let mockSettlementStatus = "SPLIT_CREATED";
  let mockSettlementUtr: string | null = null;
  let mockRefundStatus: NonNullable<RefundEntity["refund_status"]> = "PENDING";
  let lastCreatedRefundNote = "";

  const mockGateway: CashfreeGateway = {
    isConfigured: () => true,
    verifyWebhookSignature({ signature, rawBody, timestamp }) {
      const expected = signCashfreeWebhook(rawBody, timestamp);
      const a = Buffer.from(expected, "utf8");
      const b = Buffer.from(signature.trim(), "utf8");
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    },
    enableSandboxEasySplit: () =>
      Promise.resolve({
        status: "OK",
        message: "Easy Split sandbox enabled with sample vendors",
      }),
    getSandboxEasySplitStatus: () =>
      Promise.resolve({
        status: "ACTIVE",
        message: "Sandbox Easy Split active",
      }),
    createVendor: (req) =>
      Promise.resolve({
        vendor_id: req.vendor_id,
        status: mockVendorStatus,
        email: req.email,
        name: req.name,
      }),
    updateVendor: (vendorId, req) =>
      Promise.resolve({
        vendor_id: vendorId,
        status: mockVendorStatus,
        email: req.email,
      }),
    fetchVendor: (vendorId) =>
      Promise.resolve({
        vendor_id: vendorId,
        status: mockVendorStatus,
      }),
    createOrder: (req) =>
      Promise.resolve({
        cf_order_id: `cf_ord_${req.order_id}`,
        order_id: req.order_id,
        order_amount: req.order_amount,
        order_currency: req.order_currency,
        order_status: "ACTIVE",
        payment_session_id: `session_sandbox_${req.order_id}`,
      }),
    fetchOrder: (orderId) =>
      Promise.resolve({
        cf_order_id: `cf_ord_${orderId}`,
        order_id: orderId,
        order_amount: mockOrderAmountRupees,
        order_currency: "INR",
        order_status: mockOrderPaymentStatus === "SUCCESS" ? "PAID" : "ACTIVE",
      }),
    fetchOrderPayments: (orderId) =>
      Promise.resolve(
        mockOrderPaymentStatus === "PENDING"
          ? [
              {
                cf_payment_id: `cf_pay_pend_${orderId}`,
                order_id: orderId,
                payment_status: "PENDING",
                payment_amount: mockOrderAmountRupees,
              },
            ]
          : [
              {
                cf_payment_id: `cf_pay_${orderId}`,
                order_id: orderId,
                payment_status: mockOrderPaymentStatus,
                payment_amount: mockOrderAmountRupees,
                payment_completion_time: new Date().toISOString(),
                payment_message:
                  mockOrderPaymentStatus === "FAILED" ? "Simulated payment failure" : "Success",
              },
            ],
      ),
    splitOrderAfterPayment: () =>
      Promise.resolve({
        status: "SUCCESS",
        message: "Split details added successfully",
      }),
    fetchSplitOrderRecon: (orderId) =>
      Promise.resolve({
        settlement: {
          entity: "settlement",
          cf_settlement_id: 991234,
          order_id: orderId,
          order_amount: mockOrderAmountRupees,
          settlement_amount: Number((mockOrderAmountRupees * 0.95).toFixed(2)),
          transfer_utr: mockSettlementUtr,
          transfer_time: mockSettlementStatus === "SETTLED" ? new Date().toISOString() : null,
        },
        vendors: [
          {
            vendor_id: "cosv_mock",
            settlement_id: 991234,
            settlement_amount: Number((mockOrderAmountRupees * 0.95).toFixed(2)),
            settlement_eligibility_date: new Date().toISOString(),
          },
        ],
      }),
    simulateVendorSettlement: ({ status }) => {
      mockSettlementStatus = status === "SUCCESS" ? "SETTLED" : status;
      if (status === "SUCCESS") {
        mockSettlementUtr = `SBXUTR${Date.now()}`;
      }
      return Promise.resolve({
        status: "OK",
        message: `Simulated ${status}`,
      });
    },
    createRefund: (orderId, req) => {
      lastCreatedRefundNote = req.refund_note ?? "";
      const simStatus: NonNullable<RefundEntity["refund_status"]> =
        req.refund_note === "SUCCESS"
          ? "SUCCESS"
          : req.refund_note === "FAILED"
            ? "CANCELLED"
            : "PENDING";
      mockRefundStatus = simStatus;
      return Promise.resolve({
        cf_refund_id: `cf_ref_${req.refund_id}`,
        refund_id: req.refund_id,
        order_id: orderId,
        refund_amount: req.refund_amount,
        refund_status: simStatus,
        refund_arn: simStatus === "SUCCESS" ? `ARN${Date.now()}` : undefined,
      });
    },
    fetchRefund: (orderId, refundId) =>
      Promise.resolve({
        cf_refund_id: `cf_ref_${refundId}`,
        refund_id: refundId,
        order_id: orderId,
        refund_status: mockRefundStatus,
        refund_arn: mockRefundStatus === "SUCCESS" ? "ARN_SYNCED_123" : undefined,
      }),
  };

  async function apiFetch(
    pathname: string,
    options: { method?: string; cookie?: string; body?: unknown } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { "X-CampusOS-Request": "1" };
    if (options.cookie) {
      headers.Cookie = options.cookie;
    }
    let body: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }
    return fetch(`${baseUrl}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body,
    });
  }

  async function registerAndLogin(params: {
    fullName: string;
    email: string;
    username: string;
  }): Promise<string> {
    const prisma = getPrismaClient();
    clearCapturedDevEmails();

    assert.equal(
      (
        await apiFetch("/api/auth/register", {
          method: "POST",
          body: { email: params.email, password: PASSWORD },
        })
      ).status,
      201,
    );
    const createdUser = await prisma.user.findUniqueOrThrow({ where: { email: params.email } });
    createdUserIds.push(createdUser.id);

    const otp = extractOtpFromEmail(getCapturedDevEmails()[0]!.text);
    assert.equal(
      (
        await apiFetch("/api/auth/verify-email", {
          method: "POST",
          body: { email: params.email, otp },
        })
      ).status,
      200,
    );

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);

    assert.equal(
      (
        await apiFetch("/api/profiles/me", {
          method: "PATCH",
          cookie,
          body: { fullName: params.fullName, username: params.username },
        })
      ).status,
      200,
    );

    return cookie;
  }

  before(async () => {
    setCashfreeGatewayForTesting(mockGateway);
    const prisma = getPrismaClient();

    const college = await prisma.college.create({
      data: {
        name: `Payments Sandbox Tech ${RUN_ID}`,
        slug: `pay-tech-${RUN_ID}`,
        shortName: `PAY-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN_A, isActive: true }] },
      },
    });
    collegeId = college.id;

    server = http.createServer(createApp());
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    requesterCookie = await registerAndLogin({
      fullName: "Rohan Payer",
      email: `payer.${RUN_ID}@${DOMAIN_A}`,
      username: `pay_req_${RUN_ID}`,
    });
    makerCookie = await registerAndLogin({
      fullName: "Meera Maker",
      email: `maker.${RUN_ID}@${DOMAIN_A}`,
      username: `pay_maker_${RUN_ID}`,
    });
    outsiderCookie = await registerAndLogin({
      fullName: "Karan Outsider",
      email: `outsider.${RUN_ID}@${DOMAIN_A}`,
      username: `pay_out_${RUN_ID}`,
    });
  });

  after(async () => {
    setCashfreeGatewayForTesting(null);
    const prisma = getPrismaClient();

    if (createdWebhookKeys.length > 0) {
      await prisma.cashfreeWebhookEvent.deleteMany({
        where: { eventKey: { in: createdWebhookKeys } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (collegeId) {
      await prisma.college.delete({ where: { id: collegeId } }).catch(() => undefined);
    }

    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await disconnectDatabase();
  });

  void it("computes exact integer-paise splits and sandbox status without leaking secrets", async () => {
    const evenSplit = calculateSplitAmounts(50_000, 500);
    assert.equal(evenSplit.platformFeePaise, 2_500);
    assert.equal(evenSplit.makerSharePaise, 47_500);
    assert.equal(evenSplit.platformFeePaise + evenSplit.makerSharePaise, 50_000);

    const oddSplit = calculateSplitAmounts(999, 500);
    assert.equal(oddSplit.platformFeePaise + oddSplit.makerSharePaise, 999);
    assert.equal(paiseToCashfreeRupees(47_500), 475);
    assert.equal(cashfreeRupeesToPaise(475.25), 47_525);

    const statusRes = await apiFetch("/api/payments/sandbox/status", { cookie: requesterCookie });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      environment: string;
      sandboxOnly: boolean;
      baseUrl: string;
      configured: boolean;
    };
    assert.equal(statusJson.environment, "sandbox");
    assert.equal(statusJson.sandboxOnly, true);
    assert.equal(statusJson.baseUrl, "https://sandbox.cashfree.com/pg");
    assert.equal(statusJson.configured, true);
    assert.equal(JSON.stringify(statusJson).includes(TEST_WEBHOOK_SECRET), false);
  });

  void it("supports Easy Split vendor creation, Cashfree checkout, server verification, split, simulation, refunds & webhooks", async () => {
    // 1. Enable Easy Split in Sandbox
    const enableRes = await apiFetch("/api/payments/sandbox/easy-split/enable", {
      method: "POST",
      cookie: makerCookie,
    });
    assert.equal(enableRes.status, 200);

    const esStatusRes = await apiFetch("/api/payments/sandbox/easy-split/status", {
      cookie: makerCookie,
    });
    assert.equal(esStatusRes.status, 200);

    // 2. Register Maker Easy Split vendor (UPI test VPA)
    const vendorRes = await apiFetch("/api/payments/vendor", {
      method: "PUT",
      cookie: makerCookie,
      body: {
        accountType: "UPI",
        accountHolderName: "Meera Maker",
        phone: "9876543210",
        pan: "ABCDE1234F",
        upiVpa: "testsuccess@gocash",
        scheduleOption: 1,
      },
    });
    assert.equal(vendorRes.status, 200);
    const { payoutAccount } = (await vendorRes.json()) as {
      payoutAccount: { cashfreeVendorId: string; status: string; upiVpa: string };
    };
    assert.equal(payoutAccount.status, VendorStatus.ACTIVE);
    assert.equal(payoutAccount.upiVpa, "testsuccess@gocash");

    // 3. Create request -> bid -> accept -> JobAgreement (500 INR = 50000 paise)
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: requesterCookie,
      body: {
        title: `Cashfree Sandbox Split Job ${RUN_ID}`,
        description: "Assignment work to verify Cashfree Sandbox checkout and Easy Split.",
        category: AssignmentCategory.PROJECT_DOCUMENTATION,
        budgetPaise: 55_000,
        deadline: futureIso(96),
      },
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: {
        proposedPricePaise: 50_000,
        message: "Ready to complete cleanly for ₹500.",
      },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as { agreement: { id: string } };

    // 4. Access control: outsider cannot view payment overview or create order; maker cannot create order
    assert.equal(
      (await apiFetch(`/api/payments/jobs/${agreement.id}`, { cookie: outsiderCookie })).status,
      404,
    );
    assert.equal(
      (
        await apiFetch(`/api/payments/jobs/${agreement.id}/orders`, {
          method: "POST",
          cookie: makerCookie,
          body: {},
        })
      ).status,
      403,
    );

    // 5. Requester creates order -> receives paymentSessionId & exact paise breakdown
    mockOrderPaymentStatus = "PENDING";
    mockOrderAmountRupees = 500;
    const createOrderRes = await apiFetch(`/api/payments/jobs/${agreement.id}/orders`, {
      method: "POST",
      cookie: requesterCookie,
      body: { customerPhone: "9999999999", splitAtOrderCreation: false },
    });
    assert.equal(createOrderRes.status, 201);
    const { order } = (await createOrderRes.json()) as {
      order: {
        orderId: string;
        paymentSessionId: string;
        grossAmountPaise: number;
        platformFeePaise: number;
        makerSharePaise: number;
        status: string;
      };
    };
    assert.ok(order.paymentSessionId.includes("session_sandbox_"));
    assert.equal(order.grossAmountPaise, 50_000);
    assert.equal(order.platformFeePaise, 2_500);
    assert.equal(order.makerSharePaise, 47_500);
    assert.equal(order.status, PaymentStatus.CREATED);

    // 6. Server verification rejects client claim while Cashfree still reports PENDING
    const unverifiedRes = await apiFetch(`/api/payments/orders/${order.orderId}/verify`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(unverifiedRes.status, 200);
    const unverifiedJson = (await unverifiedRes.json()) as {
      verified: boolean;
      order: { status: string };
    };
    assert.equal(unverifiedJson.verified, false);
    assert.equal(unverifiedJson.order.status, PaymentStatus.PENDING);

    // 7. Webhook verification: reject tampered signature, accept valid HMAC-SHA256 & handle replay
    const timestamp = String(Date.now());
    const paymentWebhookBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: {
        order: { order_id: order.orderId, cf_order_id: 778899, order_amount: 500 },
        payment: {
          cf_payment_id: 556677,
          payment_status: "SUCCESS",
          payment_amount: 500,
          payment_time: new Date().toISOString(),
        },
      },
    });

    const badSigRes = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": "invalid_signature_value",
      },
      body: paymentWebhookBody,
    });
    assert.equal(badSigRes.status, 401);

    const validSig = signCashfreeWebhook(paymentWebhookBody, timestamp);
    const goodWhRes = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": validSig,
      },
      body: paymentWebhookBody,
    });
    assert.equal(goodWhRes.status, 200);

    // Replay same webhook -> idempotent duplicate: true
    const replayRes = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": validSig,
      },
      body: paymentWebhookBody,
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as { duplicate?: boolean };
    assert.equal(replayJson.duplicate, true);

    // Server verify also confirms PAID & prevents duplicate order creation
    mockOrderPaymentStatus = "SUCCESS";
    const verifyPaidRes = await apiFetch(`/api/payments/orders/${order.orderId}/verify`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(verifyPaidRes.status, 200);
    const verifyPaidJson = (await verifyPaidRes.json()) as {
      verified: boolean;
      order: { status: string; splitStatus: string };
    };
    assert.equal(verifyPaidJson.verified, true);
    assert.equal(verifyPaidJson.order.status, PaymentStatus.PAID);

    assert.equal(
      (
        await apiFetch(`/api/payments/jobs/${agreement.id}/orders`, {
          method: "POST",
          cookie: requesterCookie,
          body: {},
        })
      ).status,
      409,
    );

    // 8. Split After Payment -> simulate vendor settlement -> sync recon
    const splitRes = await apiFetch(`/api/payments/orders/${order.orderId}/split`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(splitRes.status, 200);
    const splitJson = (await splitRes.json()) as { order: { splitStatus: string } };
    assert.equal(splitJson.order.splitStatus, SplitOrderStatus.SPLIT_CREATED);

    const simRes = await apiFetch(`/api/payments/orders/${order.orderId}/simulate-settlement`, {
      method: "POST",
      cookie: requesterCookie,
      body: { status: "SUCCESS" },
    });
    assert.equal(simRes.status, 200);
    const simJson = (await simRes.json()) as { order: { splitStatus: string } };
    assert.equal(simJson.order.splitStatus, SplitOrderStatus.SETTLED);

    const reconRes = await apiFetch(`/api/payments/orders/${order.orderId}/sync-split`, {
      method: "POST",
      cookie: makerCookie,
    });
    assert.equal(reconRes.status, 200);
    const reconJson = (await reconRes.json()) as {
      order: { splitSettlement: { utr: string | null; settlementStatus: string } };
    };
    assert.ok(reconJson.order.splitSettlement.utr?.startsWith("SBXUTR"));
    assert.equal(reconJson.order.splitSettlement.settlementStatus, SplitOrderStatus.SETTLED);

    // 9. Maker Earnings reflects gross, fee, net share, settled total
    const earningsRes = await apiFetch("/api/payments/earnings", { cookie: makerCookie });
    assert.equal(earningsRes.status, 200);
    const earningsJson = (await earningsRes.json()) as {
      summary: {
        paidOrdersCount: number;
        grossEarnedPaise: number;
        platformFeesPaise: number;
        netMakerSharePaise: number;
        settledPaise: number;
      };
    };
    assert.equal(earningsJson.summary.paidOrdersCount, 1);
    assert.equal(earningsJson.summary.grossEarnedPaise, 50_000);
    assert.equal(earningsJson.summary.platformFeesPaise, 2_500);
    assert.equal(earningsJson.summary.netMakerSharePaise, 47_500);
    assert.equal(earningsJson.summary.settledPaise, 47_500);

    // 10. Refunds: maker forbidden; requester issues partial sandbox refund (₹150 = 15000 paise); excessive refund rejected
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
          method: "POST",
          cookie: makerCookie,
          body: { amountPaise: 15_000, reason: "Unauthorized attempt" },
        })
      ).status,
      403,
    );

    const refundRes = await apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
      method: "POST",
      cookie: requesterCookie,
      body: {
        amountPaise: 15_000,
        reason: "Partial scope reduction agreed in sandbox test",
        sandboxSimulationStatus: "SUCCESS",
      },
    });
    assert.equal(refundRes.status, 201);
    assert.equal(lastCreatedRefundNote, "SUCCESS");
    const refundJson = (await refundRes.json()) as {
      order: { status: string; refundedAmountPaise: number };
      refund: { refundId: string; status: string };
    };
    assert.equal(refundJson.refund.status, RefundStatus.SUCCESS);
    assert.equal(refundJson.order.refundedAmountPaise, 15_000);
    assert.equal(refundJson.order.status, PaymentStatus.PARTIALLY_REFUNDED);

    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
          method: "POST",
          cookie: requesterCookie,
          body: {
            amountPaise: 40_000,
            reason: "Exceeds remaining balance",
          },
        })
      ).status,
      400,
    );

    // Record webhook keys for cleanup
    const prisma = getPrismaClient();
    const webhookRows = await prisma.cashfreeWebhookEvent.findMany({
      where: { orderId: order.orderId },
      select: { eventKey: true },
    });
    for (const w of webhookRows) {
      createdWebhookKeys.push(w.eventKey);
    }
  });
});
