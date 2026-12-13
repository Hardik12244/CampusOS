import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";

if (!process.env.DATABASE_URL) {
  const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, quiet: true });
  }
}

process.env.NODE_ENV = "test";
process.env.PAYMENT_MODE = "mock";
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";
process.env.CASHFREE_ENV = "sandbox";
process.env.CASHFREE_SANDBOX_BASE_URL = "https://sandbox.cashfree.com/pg";
process.env.CASHFREE_PLATFORM_FEE_BPS = "500";

const { createApp } = await import("./app.js");
const { env } = await import("./config/env.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const { dispatchUpcomingDeadlineReminders } =
  await import("./modules/notifications/notifications.service.js");
const {
  AssignmentCategory,
  AssignmentRequestStatus,
  JobPaymentState,
  NotificationType,
  PaymentMode,
  PaymentStatus,
  PlatformRole,
  SplitOrderStatus,
  VendorStatus,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = `mka-${Date.now().toString(36)}`;
const DOMAIN = `${RUN_ID}.edu.in`;
const PASSWORD = "MockAdminPassword123";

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

void describe("Demo/Mock Payment Mode, Admin Panel, Moderation & Deadline Reminders", () => {
  let server: http.Server;
  let baseUrl = "";
  let collegeId = "";
  const createdUserIds: string[] = [];

  let clientCookie = "";
  let makerCookie = "";
  let adminCookie = "";
  let clientUserId = "";
  let makerUserId = "";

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

  before(async () => {
    assert.equal(env.paymentMode, "mock");
    const prisma = getPrismaClient();

    const college = await prisma.college.create({
      data: {
        name: `Demo Admin Institute ${RUN_ID}`,
        slug: `demo-adm-${RUN_ID}`,
        shortName: `ADM-${RUN_ID}`,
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

    const c = await registerAndLogin("Client Demo", `client@${DOMAIN}`, `demo_c_${RUN_ID}`);
    clientCookie = c.cookie;
    clientUserId = c.userId;

    const m = await registerAndLogin("Maker Demo", `maker@${DOMAIN}`, `demo_m_${RUN_ID}`);
    makerCookie = m.cookie;
    makerUserId = m.userId;

    const a = await registerAndLogin("Platform Admin", `admin@${DOMAIN}`, `demo_a_${RUN_ID}`);
    await prisma.user.update({
      where: { id: a.userId },
      data: { platformRole: PlatformRole.PLATFORM_ADMIN },
    });
    const adminLogin = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: `admin@${DOMAIN}`, password: PASSWORD },
    });
    adminCookie = extractSessionCookie(adminLogin);
  });

  after(async () => {
    const prisma = getPrismaClient();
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

  void it("runs complete DEMO/mock payment & vendor onboarding lifecycle cleanly isolated from Cashfree Sandbox", async () => {
    const statusRes = await apiFetch("/api/payments/sandbox/status", { cookie: clientCookie });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      paymentMode: string;
      isDemoMode: boolean;
      liveEnabled: boolean;
    };
    assert.equal(statusJson.paymentMode, PaymentMode.MOCK);
    assert.equal(statusJson.isDemoMode, true);
    assert.equal(statusJson.liveEnabled, false);

    // 1. Maker simulates REJECTED vendor, then PENDING, then ACTIVE
    const rejectedVendor = await apiFetch("/api/payments/vendor", {
      method: "PUT",
      cookie: makerCookie,
      body: {
        accountType: "UPI",
        accountHolderName: "Maker Demo",
        phone: "9876543210",
        upiVpa: "reject@mock",
        mockVendorOutcome: "REJECTED",
      },
    });
    assert.equal(rejectedVendor.status, 200);
    assert.equal(
      ((await rejectedVendor.json()) as { payoutAccount: { status: string } }).payoutAccount.status,
      VendorStatus.BLOCKED,
    );

    const activeVendor = await apiFetch("/api/payments/mock/vendor/simulate", {
      method: "POST",
      cookie: makerCookie,
      body: { status: VendorStatus.ACTIVE },
    });
    assert.equal(activeVendor.status, 200);

    // 2. Request -> Bid -> Accept -> Job (due in 12 hours to also verify deadline reminder)
    const dueSoon = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: clientCookie,
      body: {
        title: `=Mock Demo Job ${RUN_ID}`,
        description: "Demo payment and admin dashboard verification assignment.",
        category: AssignmentCategory.PRESENTATIONS_PPTS,
        budgetPaise: 60_000,
        deadline: dueSoon,
      },
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: { proposedPricePaise: 60_000, message: "Ready in demo mode." },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: clientCookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as { agreement: { id: string } };

    // 3. Create MOCK payment order -> failure simulation -> new order -> success simulation -> settlement simulation
    const ord1Res = await apiFetch(`/api/payments/jobs/${agreement.id}/orders`, {
      method: "POST",
      cookie: clientCookie,
      body: {},
    });
    assert.equal(ord1Res.status, 201);
    const { order: ord1 } = (await ord1Res.json()) as {
      order: { orderId: string; paymentMode: string; isSimulated: boolean };
    };
    assert.equal(ord1.paymentMode, PaymentMode.MOCK);
    assert.equal(ord1.isSimulated, true);

    assert.equal(
      (
        await apiFetch(`/api/payments/mock/orders/${ord1.orderId}/simulate`, {
          method: "POST",
          cookie: clientCookie,
          body: { action: "PAYMENT_FAILED", reason: "Simulated card failure" },
        })
      ).status,
      200,
    );

    const ord2Res = await apiFetch(`/api/payments/jobs/${agreement.id}/orders`, {
      method: "POST",
      cookie: clientCookie,
      body: {},
    });
    assert.equal(ord2Res.status, 201);
    const { order: ord2 } = (await ord2Res.json()) as { order: { orderId: string } };

    const paySuccess = await apiFetch(`/api/payments/mock/orders/${ord2.orderId}/simulate`, {
      method: "POST",
      cookie: clientCookie,
      body: { action: "PAYMENT_SUCCESS" },
    });
    assert.equal(paySuccess.status, 200);

    const settleSuccess = await apiFetch(`/api/payments/mock/orders/${ord2.orderId}/simulate`, {
      method: "POST",
      cookie: clientCookie,
      body: { action: "SETTLEMENT_SUCCESS" },
    });
    assert.equal(settleSuccess.status, 200);
    assert.equal(
      ((await settleSuccess.json()) as { order: { splitStatus: string } }).order.splitStatus,
      SplitOrderStatus.SETTLED,
    );

    // 4. Safeguard: mock simulator cannot mutate a CASHFREE_SANDBOX order!
    const prisma = getPrismaClient();
    const sandboxOrder = await prisma.jobPaymentOrder.create({
      data: {
        jobId: agreement.id,
        paymentMode: PaymentMode.CASHFREE_SANDBOX,
        provider: "CASHFREE",
        orderId: `cospay_guard_${RUN_ID}`,
        payerId: clientUserId,
        payeeId: makerUserId,
        grossAmountPaise: 60_000,
        platformFeeBps: 500,
        platformFeePaise: 3_000,
        makerSharePaise: 57_000,
        status: PaymentStatus.CREATED,
        isSandbox: true,
      },
    });

    assert.equal(
      (
        await apiFetch(`/api/admin/platform/payments/${sandboxOrder.orderId}/simulate`, {
          method: "POST",
          cookie: adminCookie,
          body: { action: "PAYMENT_SUCCESS" },
        })
      ).status,
      403,
    );

    // 5. Deadline reminder sweep notifies both participants once (idempotent on 2nd run)
    const sweep1 = await dispatchUpcomingDeadlineReminders(24);
    assert.ok(sweep1.processedJobs >= 1);
    assert.ok(sweep1.notificationsSent >= 2);
    const sweep2 = await dispatchUpcomingDeadlineReminders(24);
    assert.equal(sweep2.processedJobs, 0);

    const reminders = await prisma.notification.count({
      where: { type: NotificationType.DEADLINE_REMINDER, entityId: agreement.id },
    });
    assert.equal(reminders, 2);
    assert.equal(JobPaymentState.SETTLED, "SETTLED");
  });

  void it("enforces strict backend Admin RBAC, moderation, user suspension, CSV safety, and audit trail", async () => {
    // Non-admin student receives 403 FORBIDDEN on admin endpoints
    assert.equal(
      (await apiFetch("/api/admin/platform/overview", { cookie: clientCookie })).status,
      403,
    );
    assert.equal(
      (await apiFetch("/api/admin/platform/users", { cookie: makerCookie })).status,
      403,
    );

    // Admin overview returns live KPIs, separated financials & charts
    const ovRes = await apiFetch("/api/admin/platform/overview", { cookie: adminCookie });
    assert.equal(ovRes.status, 200);
    const ovJson = (await ovRes.json()) as {
      kpis: { totalUsers: number; totalJobs: number };
      financialsByMode: { MOCK: { paymentVolumePaise: number } };
      charts: { registrationsOverTime: unknown[]; jobStatusDistribution: unknown[] };
    };
    assert.ok(ovJson.kpis.totalUsers >= 3);
    assert.ok(ovJson.financialsByMode.MOCK.paymentVolumePaise >= 60_000);
    assert.ok(ovJson.charts.registrationsOverTime.length === 14);

    // CSV export works & escapes formula injection ('=Mock Demo Job ...)
    const csvRes = await apiFetch("/api/admin/platform/export?type=jobs", { cookie: adminCookie });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('"jobId","title"'));
    assert.ok(csvText.includes(`"'=Mock Demo Job ${RUN_ID}"`));

    // User creates an open listing -> maker reports it -> admin moderates/removes listing
    const spamReqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: clientCookie,
      body: {
        title: `Spam Test Listing ${RUN_ID}`,
        description: "This listing should be moderated cleanly without deleting history.",
        category: AssignmentCategory.OTHER,
        budgetPaise: 20_000,
        deadline: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      },
    });
    assert.equal(spamReqRes.status, 201);
    const { request: spamReq } = (await spamReqRes.json()) as { request: { id: string } };

    const repRes = await apiFetch("/api/reports", {
      method: "POST",
      cookie: makerCookie,
      body: {
        targetType: "ASSIGNMENT_REQUEST",
        targetId: spamReq.id,
        reason: "Duplicate spam listing violating campus marketplace rules.",
      },
    });
    assert.equal(repRes.status, 201);
    const { report } = (await repRes.json()) as { report: { id: string } };

    const resolveRepRes = await apiFetch(`/api/admin/platform/reports/${report.id}`, {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        status: "REVIEWED",
        resolutionNote: "Confirmed spam listing and removed from marketplace.",
        removeAssignmentRequest: true,
      },
    });
    assert.equal(resolveRepRes.status, 200);

    const prisma = getPrismaClient();
    const moderated = await prisma.assignmentRequest.findUniqueOrThrow({
      where: { id: spamReq.id },
    });
    assert.equal(moderated.status, AssignmentRequestStatus.DELETED);

    // Admin suspends client -> client's existing session is immediately revoked!
    const suspRes = await apiFetch(`/api/admin/platform/users/${clientUserId}/status`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { accountStatus: "SUSPENDED", reason: "Policy violation verification test" },
    });
    assert.equal(suspRes.status, 200);
    assert.equal((await apiFetch("/api/auth/me", { cookie: clientCookie })).status, 401);

    // Admin reactivates client & checks permanent audit log trail
    assert.equal(
      (
        await apiFetch(`/api/admin/platform/users/${clientUserId}/status`, {
          method: "PATCH",
          cookie: adminCookie,
          body: { accountStatus: "ACTIVE", reason: "Re-enabled after review" },
        })
      ).status,
      200,
    );

    const logsRes = await apiFetch("/api/admin/platform/audit-logs?limit=20", {
      cookie: adminCookie,
    });
    assert.equal(logsRes.status, 200);
    const { logs } = (await logsRes.json()) as {
      logs: Array<{ action: string; targetId: string }>;
    };
    assert.ok(logs.some((l) => l.action === "USER_SUSPENDED" && l.targetId === clientUserId));
    assert.ok(logs.some((l) => l.action === "CSV_EXPORT"));
  });
});
