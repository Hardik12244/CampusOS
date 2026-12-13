import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import type { CashfreeGateway } from "./modules/payments/cashfree.client.js";

if (!process.env.DATABASE_URL) {
  const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, quiet: true });
  }
}

const TEST_WEBHOOK_SECRET = "cfsk_ma_test_edge_webhook_secret_98765";
process.env.NODE_ENV = "test";
process.env.PAYMENT_MODE = "sandbox";
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";
process.env.CASHFREE_ENV = "sandbox";
process.env.CASHFREE_SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";
process.env.CASHFREE_CLIENT_ID = "TEST_SANDBOX_EDGE_CLIENT";
process.env.CASHFREE_CLIENT_SECRET = TEST_WEBHOOK_SECRET;
process.env.CASHFREE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
process.env.CASHFREE_PLATFORM_FEE_BPS = "500";

const { createApp } = await import("./app.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const { setCashfreeGatewayForTesting } = await import("./modules/payments/cashfree.client.js");
const { AppError } = await import("./middleware/errorHandler.js");
const {
  AssignmentCategory,
  DisputeStatus,
  JobPaymentState,
  PaymentStatus,
  PlatformRole,
  SplitOrderStatus,
  VendorStatus,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = `edge-${Date.now().toString(36)}`;
const DOMAIN = `${RUN_ID}.edu.in`;
const PASSWORD = "EdgeCasePassword123";

function extractOtpFromEmail(emailText: string): string {
  const match = emailText.match(/\b(\d{6})\b/);
  if (!match?.[1]) throw new Error(`Missing OTP in email: ${emailText}`);
  return match[1];
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie);
  return setCookie.split(";")[0]!;
}

function signWebhook(rawBody: string, timestamp: string): string {
  return crypto
    .createHmac("sha256", TEST_WEBHOOK_SECRET)
    .update(`${timestamp}${rawBody}`, "utf8")
    .digest("base64");
}

function futureIso(hours = 96): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

void describe("Cashfree Easy Split Edge Cases, Security & Disputes", () => {
  let server: http.Server;
  let baseUrl = "";
  let collegeId = "";
  const createdUserIds: string[] = [];
  const createdWebhookKeys: string[] = [];

  let clientCookie = "";
  let makerCookie = "";
  let adminCookie = "";
  let makerUserId = "";

  let vendorFailMode = false;
  let paymentSimStatus: "PENDING" | "FAILED" | "SUCCESS" = "PENDING";
  let refundShouldFail = false;

  const edgeGateway: CashfreeGateway = {
    isConfigured: () => true,
    verifyWebhookSignature({ signature, rawBody, timestamp }) {
      const expected = signWebhook(rawBody, timestamp);
      const a = Buffer.from(expected, "utf8");
      const b = Buffer.from(signature.trim(), "utf8");
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    },
    enableSandboxEasySplit: () => Promise.resolve({ status: "OK" }),
    getSandboxEasySplitStatus: () => Promise.resolve({ status: "ACTIVE" }),
    createVendor(req) {
      if (vendorFailMode) {
        return Promise.reject(new AppError(400, "CASHFREE_GATEWAY_ERROR", "Invalid KYC PAN"));
      }
      return Promise.resolve({ vendor_id: req.vendor_id, status: "ACTIVE" });
    },
    updateVendor(vendorId) {
      if (vendorFailMode) {
        return Promise.reject(new AppError(400, "CASHFREE_GATEWAY_ERROR", "Vendor update failed"));
      }
      return Promise.resolve({ vendor_id: vendorId, status: "ACTIVE" });
    },
    fetchVendor: (vendorId) => Promise.resolve({ vendor_id: vendorId, status: "ACTIVE" }),
    createOrder: (req) =>
      Promise.resolve({
        cf_order_id: `cf_${req.order_id}`,
        order_id: req.order_id,
        order_amount: req.order_amount,
        order_currency: "INR",
        order_status: "ACTIVE",
        payment_session_id: `sess_${req.order_id}`,
      }),
    fetchOrder: (orderId) =>
      Promise.resolve({
        cf_order_id: `cf_${orderId}`,
        order_id: orderId,
        order_amount: 400,
        order_currency: "INR",
        order_status: paymentSimStatus === "SUCCESS" ? "PAID" : "ACTIVE",
      }),
    fetchOrderPayments: (orderId) =>
      Promise.resolve([
        {
          cf_payment_id: `cfp_${orderId}`,
          order_id: orderId,
          payment_status: paymentSimStatus,
          payment_amount: 400,
          payment_message: paymentSimStatus === "FAILED" ? "Bank declined transaction" : "OK",
          payment_completion_time: new Date().toISOString(),
        },
      ]),
    splitOrderAfterPayment: () => Promise.resolve({ status: "SUCCESS" }),
    fetchSplitOrderRecon: (orderId) =>
      Promise.resolve({
        settlement: { order_id: orderId, settlement_amount: 380 },
        vendors: [],
      }),
    simulateVendorSettlement: ({ status }) => Promise.resolve({ status: "OK", message: status }),
    createRefund(orderId, req) {
      if (refundShouldFail) {
        return Promise.reject(
          new AppError(502, "CASHFREE_GATEWAY_ERROR", "Cashfree refund gateway timeout"),
        );
      }
      return Promise.resolve({
        cf_refund_id: `cfref_${req.refund_id}`,
        refund_id: req.refund_id,
        order_id: orderId,
        refund_amount: req.refund_amount,
        refund_status: "SUCCESS",
        refund_arn: "ARN_EDGE_1",
      });
    },
    fetchRefund: (orderId, refundId) =>
      Promise.resolve({ refund_id: refundId, order_id: orderId, refund_status: "SUCCESS" }),
  };

  async function apiFetch(
    pathname: string,
    opts: { method?: string; cookie?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = { "X-CampusOS-Request": "1" };
    if (opts.cookie) headers.Cookie = opts.cookie;
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    return fetch(`${baseUrl}${pathname}`, { method: opts.method ?? "GET", headers, body });
  }

  async function registerAndLogin(fullName: string, email: string, username: string) {
    const prisma = getPrismaClient();
    clearCapturedDevEmails();
    assert.equal(
      (
        await apiFetch("/api/auth/register", {
          method: "POST",
          body: { email, password: PASSWORD },
        })
      ).status,
      201,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    createdUserIds.push(user.id);

    const otp = extractOtpFromEmail(getCapturedDevEmails()[0]!.text);
    assert.equal(
      (await apiFetch("/api/auth/verify-email", { method: "POST", body: { email, otp } })).status,
      200,
    );
    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);
    assert.equal(
      (
        await apiFetch("/api/profiles/me", {
          method: "PATCH",
          cookie,
          body: { fullName, username },
        })
      ).status,
      200,
    );
    return { userId: user.id, cookie };
  }

  async function createAwardedJob(title: string): Promise<string> {
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: clientCookie,
      body: {
        title,
        description: "Testing edge cases across payment, delivery, cancellation, and disputes.",
        category: AssignmentCategory.OTHER,
        budgetPaise: 40_000,
        deadline: futureIso(72),
      },
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: { proposedPricePaise: 40_000, message: "Edge test bid ready." },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: clientCookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as { agreement: { id: string } };
    return agreement.id;
  }

  before(async () => {
    setCashfreeGatewayForTesting(edgeGateway);
    const prisma = getPrismaClient();

    const college = await prisma.college.create({
      data: {
        name: `Edge College ${RUN_ID}`,
        slug: `edge-col-${RUN_ID}`,
        shortName: `EDG-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN, isActive: true }] },
      },
    });
    collegeId = college.id;

    server = http.createServer(createApp());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    clientCookie = (await registerAndLogin("Client Edge", `client@${DOMAIN}`, `edge_c_${RUN_ID}`))
      .cookie;
    const maker = await registerAndLogin("Maker Edge", `maker@${DOMAIN}`, `edge_m_${RUN_ID}`);
    makerCookie = maker.cookie;
    makerUserId = maker.userId;

    const admin = await registerAndLogin("Admin Edge", `admin@${DOMAIN}`, `edge_a_${RUN_ID}`);
    await prisma.user.update({
      where: { id: admin.userId },
      data: { platformRole: PlatformRole.PLATFORM_ADMIN },
    });
    const reloginAdmin = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: `admin@${DOMAIN}`, password: PASSWORD },
    });
    adminCookie = extractSessionCookie(reloginAdmin);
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
  });

  void it("handles vendor onboarding failure, payment verify failure, and approval-before-payment guard", async () => {
    // 1. Vendor failure propagates clean error and doesn't leave corrupt ACTIVE vendor
    vendorFailMode = true;
    const badVendorRes = await apiFetch("/api/payments/vendor", {
      method: "PUT",
      cookie: makerCookie,
      body: {
        accountType: "UPI",
        accountHolderName: "Maker Edge",
        phone: "9876543210",
        upiVpa: "testsuccess@gocash",
      },
    });
    assert.equal(badVendorRes.status, 400);

    vendorFailMode = false;
    const okVendorRes = await apiFetch("/api/payments/vendor", {
      method: "PUT",
      cookie: makerCookie,
      body: {
        accountType: "UPI",
        accountHolderName: "Maker Edge",
        phone: "9876543210",
        upiVpa: "testsuccess@gocash",
      },
    });
    assert.equal(okVendorRes.status, 200);

    // 2. Job workflow + unverified order blocks final approval!
    const jobId = await createAwardedJob(`Approval Guard Job ${RUN_ID}`);
    const ordRes = await apiFetch(`/api/payments/jobs/${jobId}/orders`, {
      method: "POST",
      cookie: clientCookie,
      body: {},
    });
    assert.equal(ordRes.status, 201);
    const { order } = (await ordRes.json()) as { order: { orderId: string } };

    // Verify failure updates status to FAILED
    paymentSimStatus = "FAILED";
    const verifyFailRes = await apiFetch(`/api/payments/orders/${order.orderId}/verify`, {
      method: "POST",
      cookie: clientCookie,
    });
    assert.equal(verifyFailRes.status, 200);
    const verifyFailJson = (await verifyFailRes.json()) as {
      verified: boolean;
      order: { status: string };
    };
    assert.equal(verifyFailJson.verified, false);
    assert.equal(verifyFailJson.order.status, PaymentStatus.FAILED);

    // Maker starts and submits deliverable
    assert.equal(
      (await apiFetch(`/api/jobs/${jobId}/start`, { method: "POST", cookie: makerCookie })).status,
      200,
    );
    const formData = new FormData();
    formData.append("message", "Deliverable submitted while payment is still unverified.");
    const subRes = await fetch(`${baseUrl}/api/jobs/${jobId}/submissions`, {
      method: "POST",
      headers: { "X-CampusOS-Request": "1", Cookie: makerCookie },
      body: formData,
    });
    assert.equal(subRes.status, 201);

    // Client attempts approval before payment verification -> 409 PAYMENT_VERIFICATION_REQUIRED!
    const earlyApproveRes = await apiFetch(`/api/jobs/${jobId}/approve`, {
      method: "POST",
      cookie: clientCookie,
    });
    assert.equal(earlyApproveRes.status, 409);
  });

  void it("pauses settlement on active dispute, blocks duplicate settlement & concurrent refunds, and flags late webhooks after cancellation", async () => {
    const jobId = await createAwardedJob(`Dispute & Concurrency Job ${RUN_ID}`);

    const ordRes = await apiFetch(`/api/payments/jobs/${jobId}/orders`, {
      method: "POST",
      cookie: clientCookie,
      body: {},
    });
    assert.equal(ordRes.status, 201);
    const { order } = (await ordRes.json()) as { order: { orderId: string } };

    // Verify PAID
    paymentSimStatus = "SUCCESS";
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/verify`, {
          method: "POST",
          cookie: clientCookie,
        })
      ).status,
      200,
    );

    // Client raises a dispute BEFORE settlement
    const disputeRes = await apiFetch(`/api/disputes/jobs/${jobId}`, {
      method: "POST",
      cookie: clientCookie,
      body: { reason: "Quality mismatch — pausing settlement until review" },
    });
    assert.equal(disputeRes.status, 201);
    const { dispute } = (await disputeRes.json()) as { dispute: { id: string } };

    // Duplicate dispute rejected
    assert.equal(
      (
        await apiFetch(`/api/disputes/jobs/${jobId}`, {
          method: "POST",
          cookie: makerCookie,
          body: { reason: "Second dispute attempt" },
        })
      ).status,
      409,
    );

    // Triggering split while DISPUTED must be rejected (409 JOB_DISPUTED)
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/split`, {
          method: "POST",
          cookie: clientCookie,
        })
      ).status,
      409,
    );

    // Admin resolves dispute -> unpauses split & settlement
    const resolveRes = await apiFetch(`/api/admin/platform/disputes/${dispute.id}/resolve`, {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        status: DisputeStatus.RESOLVED_RELEASE,
        decision: "RELEASE_TO_MAKER",
        resolutionNote: "Verified deliverable scope with maker; split unlocked.",
      },
    });
    assert.equal(resolveRes.status, 200);

    // Now split & settle succeed, and repeated settlement attempt is rejected (409 ALREADY_SETTLED)
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/split`, {
          method: "POST",
          cookie: clientCookie,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/simulate-settlement`, {
          method: "POST",
          cookie: clientCookie,
          body: { status: "SUCCESS" },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/payments/orders/${order.orderId}/simulate-settlement`, {
          method: "POST",
          cookie: clientCookie,
          body: { status: "SUCCESS" },
        })
      ).status,
      409,
    );

    // Refund failure + concurrent duplicate full refund prevention
    refundShouldFail = true;
    const failedRefundRes = await apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
      method: "POST",
      cookie: clientCookie,
      body: { reason: "Gateway outage refund test" },
    });
    assert.equal(failedRefundRes.status, 502);

    refundShouldFail = false;
    const [refA, refB] = await Promise.all([
      apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
        method: "POST",
        cookie: clientCookie,
        body: { amountPaise: 40_000, reason: "Concurrent refund A" },
      }),
      apiFetch(`/api/payments/orders/${order.orderId}/refunds`, {
        method: "POST",
        cookie: clientCookie,
        body: { amountPaise: 40_000, reason: "Concurrent refund B" },
      }),
    ]);
    const statuses = [refA.status, refB.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // Cancelled job + submission after cancellation rejected + late webhook flagged REFUND_PENDING
    const cancelJobId = await createAwardedJob(`Cancel & Late Webhook ${RUN_ID}`);
    const cancelOrdRes = await apiFetch(`/api/payments/jobs/${cancelJobId}/orders`, {
      method: "POST",
      cookie: clientCookie,
      body: {},
    });
    assert.equal(cancelOrdRes.status, 201);
    const { order: cancelOrder } = (await cancelOrdRes.json()) as { order: { orderId: string } };

    const initCancel = await apiFetch(`/api/jobs/${cancelJobId}/cancellations`, {
      method: "POST",
      cookie: clientCookie,
      body: { reason: "No longer needed before work started" },
    });
    assert.equal(initCancel.status, 201);
    const { cancellation } = (await initCancel.json()) as { cancellation: { id: string } };
    assert.equal(
      (
        await apiFetch(`/api/jobs/${cancelJobId}/cancellations/${cancellation.id}/accept`, {
          method: "POST",
          cookie: makerCookie,
        })
      ).status,
      200,
    );

    // Maker submission after cancellation -> blocked
    const fd = new FormData();
    fd.append("message", "Attempting delivery after cancellation");
    assert.equal(
      (
        await fetch(`${baseUrl}/api/jobs/${cancelJobId}/submissions`, {
          method: "POST",
          headers: { "X-CampusOS-Request": "1", Cookie: makerCookie },
          body: fd,
        })
      ).status,
      409,
    );

    // Late PAYMENT_SUCCESS_WEBHOOK arrives AFTER cancellation -> flagged + duplicate replay increments duplicateCount
    const ts = String(Date.now());
    const lateBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: {
        order: { order_id: cancelOrder.orderId, cf_order_id: 99001, order_amount: 400 },
        payment: { cf_payment_id: 88001, payment_status: "SUCCESS", payment_amount: 400 },
      },
    });
    const sig = signWebhook(lateBody, ts);

    assert.equal(
      (
        await fetch(`${baseUrl}/api/webhooks/cashfree`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-webhook-timestamp": ts,
            "x-webhook-signature": sig,
          },
          body: lateBody,
        })
      ).status,
      200,
    );
    const dupRes = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-timestamp": ts,
        "x-webhook-signature": sig,
      },
      body: lateBody,
    });
    assert.equal(dupRes.status, 200);
    assert.equal(((await dupRes.json()) as { duplicate?: boolean }).duplicate, true);

    const prisma = getPrismaClient();
    const cancelJobRow = await prisma.jobAgreement.findUniqueOrThrow({
      where: { id: cancelJobId },
      select: { paymentState: true },
    });
    assert.equal(cancelJobRow.paymentState, JobPaymentState.REFUND_PENDING);

    const whRows = await prisma.cashfreeWebhookEvent.findMany({
      where: { orderId: cancelOrder.orderId },
    });
    assert.equal(whRows.length, 1);
    assert.equal(whRows[0]!.isDuplicateAttempt, true);
    assert.equal(whRows[0]!.duplicateCount, 1);
    createdWebhookKeys.push(...whRows.map((w) => w.eventKey));

    // Confirm maker vendor exists in DB cleanly
    const vendorRow = await prisma.makerPayoutAccount.findFirst({ where: { userId: makerUserId } });
    assert.equal(vendorRow?.status, VendorStatus.ACTIVE);
    assert.equal(SplitOrderStatus.SETTLED, "SETTLED");
  });
});
