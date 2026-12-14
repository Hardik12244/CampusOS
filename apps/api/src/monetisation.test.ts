import assert from "node:assert/strict";
import crypto from "node:crypto";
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
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";

const { createApp } = await import("./app.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const { AssignmentCategory, PlatformRole, disconnectDatabase, getPrismaClient } =
  await import("@campus-os/database");

const RUN_ID = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
const DOMAIN = `monet-${RUN_ID}.edu.in`;
const PASSWORD = "MonetPassword123";

function extractOtp(text: string): string {
  const m = text.match(/\b(\d{6})\b/);
  if (!m?.[1]) throw new Error(`OTP missing in email: ${text}`);
  return m[1];
}

function extractCookie(res: Response): string {
  const sc = res.headers.get("set-cookie");
  assert.ok(sc);
  return sc.split(";")[0]!;
}

void describe("CampusOS Monetisation & Launch Entitlements", () => {
  const prisma = getPrismaClient();
  let server: http.Server;
  let baseUrl = "";

  let collegeId = "";
  let studentCookie = "";
  let makerCookie = "";
  let adminCookie = "";
  let adminId = "";
  const createdUsers: string[] = [];

  async function apiFetch(
    pathname: string,
    options: { method?: string; cookie?: string; body?: unknown; formData?: FormData } = {},
  ) {
    const headers: Record<string, string> = { "X-CampusOS-Request": "1" };
    if (options.cookie) headers.Cookie = options.cookie;
    if (collegeId) headers["X-CampusOS-College-Id"] = collegeId;

    let body: FormData | string | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    return fetch(`${baseUrl}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body: body as RequestInit["body"],
    });
  }

  async function signupStudent(label: string) {
    const email = `${label}-${RUN_ID}@${DOMAIN}`;
    clearCapturedDevEmails();
    const reg = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email, password: PASSWORD },
    });
    assert.equal(reg.status, 201);
    const otp = extractOtp(getCapturedDevEmails().find((e) => e.to === email)!.text);

    await apiFetch("/api/auth/verify-email", { method: "POST", body: { email, otp } });
    const login = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email, password: PASSWORD },
    });
    assert.equal(login.status, 200);
    const json = (await login.json()) as { user: { id: string } };
    createdUsers.push(json.user.id);
    return { userId: json.user.id, cookie: extractCookie(login) };
  }

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const college = await prisma.college.create({
      data: {
        name: `Monetisation Campus ${RUN_ID}`,
        slug: `monet-${RUN_ID}`,
        shortName: `MC-${RUN_ID}`,
        city: "Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: { domain: DOMAIN, isActive: true } },
      },
    });
    collegeId = college.id;

    const s = await signupStudent("student");
    const m = await signupStudent("maker");
    const a = await signupStudent("admin");
    studentCookie = s.cookie;
    makerCookie = m.cookie;
    adminId = a.userId;
    adminCookie = a.cookie;

    await prisma.user.update({
      where: { id: adminId },
      data: { platformRole: PlatformRole.PLATFORM_ADMIN },
    });
  });

  after(async () => {
    await prisma.monetisationConfig
      .update({
        where: { id: "default" },
        data: {
          launchModeEnabled: false,
          clientRequestFeePaise: null,
          makerWeeklyPricePaise: null,
        },
      })
      .catch(() => undefined);
    await prisma.planDefinition
      .update({
        where: { id: "maker_weekly" },
        data: {
          pricePaise: null,
          isAvailableForPurchase: false,
          isActive: false,
        },
      })
      .catch(() => undefined);
    await prisma.planDefinition
      .update({
        where: { id: "client_per_request" },
        data: {
          pricePaise: null,
          isAvailableForPurchase: false,
          isActive: false,
        },
      })
      .catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    if (collegeId) {
      await prisma.college.delete({ where: { id: collegeId } }).catch(() => undefined);
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectDatabase();
  });

  void it("exposes transparent pricing structure with Free Launch active and paid upgrades disabled", async () => {
    const overviewRes = await apiFetch("/api/monetisation/overview");
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as {
      config: {
        launchModeEnabled: boolean;
        freeLaunchActive: boolean;
        clientRequestFeePaise: number | null;
        makerWeeklyPricePaise: number | null;
      };
      plans: Array<{
        id: string;
        code: string;
        pricePaise: number | null;
        isDefined: boolean;
        isAvailableForPurchase: boolean;
      }>;
    };

    assert.equal(overview.config.launchModeEnabled, false);
    assert.equal(overview.config.freeLaunchActive, true);
    assert.equal(overview.config.clientRequestFeePaise, null);
    assert.equal(overview.config.makerWeeklyPricePaise, null);
    assert.equal(overview.plans.length, 4);

    const clientFuture = overview.plans.find((p) => p.id === "client_per_request")!;
    const makerWeekly = overview.plans.find((p) => p.id === "maker_weekly")!;
    assert.equal(clientFuture.pricePaise, null);
    assert.equal(clientFuture.isAvailableForPurchase, false);
    assert.equal(makerWeekly.pricePaise, null);
    assert.equal(makerWeekly.isAvailableForPurchase, false);
  });

  void it("assigns Free Launch plans automatically on signup and rejects fake checkout calls", async () => {
    const myRes = await apiFetch("/api/monetisation/me", { cookie: studentCookie });
    assert.equal(myRes.status, 200);
    const myJson = (await myRes.json()) as {
      entitlements: {
        freeLaunchActive: boolean;
        canPostAssignment: boolean;
        effectiveRequestFeePaise: number;
        canSubmitBid: boolean;
        unlimitedBids: boolean;
      };
      activeClientSubscription: { planId: string; status: string };
      activeMakerSubscription: { planId: string; status: string };
    };

    assert.equal(myJson.entitlements.freeLaunchActive, true);
    assert.equal(myJson.entitlements.canPostAssignment, true);
    assert.equal(myJson.entitlements.effectiveRequestFeePaise, 0);
    assert.equal(myJson.entitlements.canSubmitBid, true);
    assert.equal(myJson.entitlements.unlimitedBids, true);
    assert.equal(myJson.activeClientSubscription.planId, "client_free");
    assert.equal(myJson.activeMakerSubscription.planId, "maker_free");

    // Client can post request freely and Maker can bid freely during Free Launch
    const fd = new FormData();
    fd.append("title", `Launch Free Test Request ${RUN_ID}`);
    fd.append("description", "Posting freely during initial campus launch period.");
    fd.append("category", AssignmentCategory.NOTES_PREPARATION);
    fd.append("budgetPaise", "35000");
    fd.append("deadline", new Date(Date.now() + 72 * 3600 * 1000).toISOString());

    const postRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: studentCookie,
      formData: fd,
    });
    assert.equal(postRes.status, 201);
    const { request } = (await postRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: {
        proposedPricePaise: 32000,
        message: "Submitting free bid under Maker Free Launch Plan.",
      },
    });
    assert.equal(bidRes.status, 201);

    // Paid upgrade endpoint cleanly blocks upgrades while Free Launch is active
    const subRes = await apiFetch("/api/monetisation/subscribe", {
      method: "POST",
      cookie: makerCookie,
      body: { planId: "maker_weekly" },
    });
    assert.equal(subRes.status, 403);
  });

  void it("enforces Admin authorization and allows configurable weekly pricing without inventing a price", async () => {
    const studentTry = await apiFetch("/api/admin/platform/monetisation", {
      cookie: studentCookie,
    });
    assert.equal(studentTry.status, 403);

    // Cannot enable paid mode without setting makerWeeklyPricePaise first
    const invalidEnableRes = await apiFetch("/api/admin/platform/monetisation/config", {
      method: "PATCH",
      cookie: adminCookie,
      body: { launchModeEnabled: true },
    });
    assert.equal(invalidEnableRes.status, 400);

    // Admin sets configurable future weekly price while keeping Free Launch active
    const updateRes = await apiFetch("/api/admin/platform/monetisation/config", {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        launchModeEnabled: false,
        clientRequestFeePaise: 500,
        makerWeeklyPricePaise: 4900,
        notes: "Configured preview weekly price; launch remains free.",
      },
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = (await updateRes.json()) as {
      config: { makerWeeklyPricePaise: number; launchModeEnabled: boolean };
    };
    assert.equal(updatedJson.config.makerWeeklyPricePaise, 4900);
    assert.equal(updatedJson.config.launchModeEnabled, false);
  });
});
