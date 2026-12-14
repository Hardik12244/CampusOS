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
const { AssignmentCategory, JobStatus, PlatformRole, disconnectDatabase, getPrismaClient } =
  await import("@campus-os/database");

const RUN_ID = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
const DOMAIN_A = `trust-${RUN_ID}.edu.in`;
const PASSWORD = "TrustPassword123";

function extractOtpFromEmail(emailText: string): string {
  const match = emailText.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`Could not extract 6-digit OTP from email: ${emailText}`);
  }
  return match[1];
}

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0]!;
}

function futureIso(hoursFromNow = 72): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

function makePngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01,
  ]);
}

function makePdfBuffer(): Buffer {
  return Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
    "ascii",
  );
}

void describe("CampusOS Trust, Mutual Handover, Amendments, Disputes & Accountability", () => {
  const prisma = getPrismaClient();
  let server: http.Server;
  let baseUrl = "";

  let collegeId = "";
  let clientId = "";
  let makerId = "";
  let adminId = "";

  let clientUsername = "";
  let makerUsername = "";
  let peerUsername = "";

  let clientCookie = "";
  let makerCookie = "";
  let peerCookie = "";
  let adminCookie = "";

  const createdUserIds: string[] = [];

  async function apiFetch(
    pathname: string,
    options: {
      method?: string;
      cookie?: string;
      body?: unknown;
      formData?: FormData;
    } = {},
  ) {
    const headers: Record<string, string> = {
      "X-CampusOS-Request": "1",
    };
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

  async function registerAndLogin(label: string, fullName: string, username: string) {
    const email = `${label}-${RUN_ID}@${DOMAIN_A}`;
    clearCapturedDevEmails();

    const regRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email, password: PASSWORD },
    });
    assert.equal(regRes.status, 201);

    const captured = getCapturedDevEmails().find((m) => m.to === email);
    assert.ok(captured);
    const otp = extractOtpFromEmail(captured.text);

    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email, otp },
    });
    assert.equal(verifyRes.status, 200);

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);
    const loginJson = (await loginRes.json()) as { user: { id: string } };
    createdUserIds.push(loginJson.user.id);

    const patchRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie,
      body: { fullName, username },
    });
    assert.equal(patchRes.status, 200);

    return { userId: loginJson.user.id, cookie, username };
  }

  async function createAwardedJob(title: string, pricePaise = 40000) {
    const fd = new FormData();
    fd.append("title", title);
    fd.append("description", "Handwritten assignment sheets needed cleanly in neat ink.");
    fd.append("additionalInstructions", "Leave 1 inch margin on every A4 ruled sheet.");
    fd.append("category", AssignmentCategory.HANDWRITTEN_ASSIGNMENTS);
    fd.append("budgetPaise", String(pricePaise));
    fd.append("deadline", futureIso(96));

    const createReqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: clientCookie,
      formData: fd,
    });
    assert.equal(createReqRes.status, 201);
    const { request } = (await createReqRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: {
        proposedPricePaise: pricePaise,
        message: "I can write neat A4 sheets with diagrams and deliver at the library.",
      },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: clientCookie,
    });
    assert.equal(acceptRes.status, 200);
    const acceptJson = (await acceptRes.json()) as { agreement: { id: string } };
    return acceptJson.agreement.id;
  }

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const college = await prisma.college.create({
      data: {
        name: `Trust Test Campus ${RUN_ID}`,
        slug: `trust-test-${RUN_ID}`,
        shortName: `TTC-${RUN_ID}`,
        city: "Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: { domain: DOMAIN_A, isActive: true } },
      },
    });
    collegeId = college.id;

    const unameSuffix = RUN_ID.replace(/-/g, "_");
    const c = await registerAndLogin("client", "Client Trust", `client_t_${unameSuffix}`);
    const m = await registerAndLogin("maker", "Maker Trust", `maker_t_${unameSuffix}`);
    const p = await registerAndLogin("peer", "Peer Trust", `peer_t_${unameSuffix}`);
    const a = await registerAndLogin("admin", "Admin Trust", `admin_t_${unameSuffix}`);

    clientId = c.userId;
    clientCookie = c.cookie;
    clientUsername = c.username;

    makerId = m.userId;
    makerCookie = m.cookie;
    makerUsername = m.username;

    peerCookie = p.cookie;
    peerUsername = p.username;

    adminId = a.userId;
    adminCookie = a.cookie;

    await prisma.user.update({
      where: { id: adminId },
      data: { platformRole: PlatformRole.PLATFORM_ADMIN },
    });
  });

  after(async () => {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    if (collegeId) {
      await prisma.college.delete({ where: { id: collegeId } }).catch(() => undefined);
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectDatabase();
  });

  void it("verifies Cashfree routes are completely removed (404)", async () => {
    const webhookRes = await apiFetch("/api/webhooks/cashfree", {
      method: "POST",
      body: { test: true },
    });
    assert.equal(webhookRes.status, 404);

    const payRes = await apiFetch("/api/payments/sandbox/status", { cookie: clientCookie });
    assert.equal(payRes.status, 404);
  });

  void it("enforces Maker UPI privacy settings and supports UPI QR upload", async () => {
    const qrFd = new FormData();
    qrFd.append(
      "upiQr",
      new Blob([new Uint8Array(makePngBuffer())], { type: "image/png" }),
      "qr.png",
    );
    const uploadQrRes = await apiFetch("/api/profiles/me/upi-qr", {
      method: "POST",
      cookie: makerCookie,
      formData: qrFd,
    });
    assert.equal(uploadQrRes.status, 200);

    const setUpiRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie: makerCookie,
      body: {
        upiId: "maker.bpit@okaxis",
        upiVisibility: "JOB_PARTICIPANTS_ONLY",
      },
    });
    assert.equal(setUpiRes.status, 200);

    // Peer without shared job cannot see JOB_PARTICIPANTS_ONLY UPI details
    const peerProfileRes = await apiFetch(`/api/profiles/${makerUsername}`, { cookie: peerCookie });
    assert.equal(peerProfileRes.status, 200);
    const peerProfileJson = (await peerProfileRes.json()) as {
      profile: { upiId: string | null; upiQrUrl: string | null };
    };
    assert.equal(peerProfileJson.profile.upiId, null);
    assert.equal(peerProfileJson.profile.upiQrUrl, null);
  });

  void it("runs complete Agreement -> Amendment -> Physical UPI Handover -> Mutual Confirmation -> Reviews lifecycle", async () => {
    const jobId = await createAwardedJob(`Physics Practical Sheets ${RUN_ID}`, 45000);

    // Job detail exposes locked requirements + Maker UPI details to participants
    const detailRes = await apiFetch(`/api/jobs/${jobId}`, { cookie: clientCookie });
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as {
      job: {
        requirementsSnapshot: string;
        additionalConditions: string;
        providerUpi: { upiId: string | null; upiQrUrl: string | null };
      };
    };
    assert.ok(detailJson.job.requirementsSnapshot.includes("Handwritten"));
    assert.ok(detailJson.job.additionalConditions.includes("margin"));
    assert.equal(detailJson.job.providerUpi.upiId, "maker.bpit@okaxis");
    assert.ok(detailJson.job.providerUpi.upiQrUrl);

    // Amendment workflow: Client proposes price change -> cannot self-approve -> Maker approves
    const amendRes = await apiFetch(`/api/jobs/${jobId}/amendments`, {
      method: "POST",
      cookie: clientCookie,
      body: {
        proposedPricePaise: 50000,
        proposedConditions: "Include spiral binding at campus gate",
        reason: "Added extra 5 pages of lab circuit diagrams per mutual chat.",
      },
    });
    assert.equal(amendRes.status, 201);
    const { amendment } = (await amendRes.json()) as { amendment: { id: string } };

    const selfApproveRes = await apiFetch(`/api/jobs/${jobId}/amendments/${amendment.id}/respond`, {
      method: "POST",
      cookie: clientCookie,
      body: { action: "APPROVE" },
    });
    assert.equal(selfApproveRes.status, 403);

    const makerApproveAmendRes = await apiFetch(
      `/api/jobs/${jobId}/amendments/${amendment.id}/respond`,
      {
        method: "POST",
        cookie: makerCookie,
        body: { action: "APPROVE", responseNote: "Agreed to 500 INR with binding." },
      },
    );
    assert.equal(makerApproveAmendRes.status, 200);
    const amendDoneJson = (await makerApproveAmendRes.json()) as {
      job: { agreedPricePaise: number; additionalConditions: string };
    };
    assert.equal(amendDoneJson.job.agreedPricePaise, 50000);
    assert.ok(amendDoneJson.job.additionalConditions.includes("spiral binding"));

    // Start work -> Ready for handover -> Schedule handover
    assert.equal(
      (await apiFetch(`/api/jobs/${jobId}/start`, { method: "POST", cookie: makerCookie })).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobId}/ready-for-handover`, {
          method: "POST",
          cookie: makerCookie,
          body: { note: "All sheets and spiral binding completed." },
        })
      ).status,
      200,
    );

    const scheduleRes = await apiFetch(`/api/jobs/${jobId}/handover`, {
      method: "POST",
      cookie: clientCookie,
      body: {
        paymentMethod: "UPI",
        handoverLocation: "BPIT Central Library Steps",
        handoverScheduledAt: futureIso(4),
        handoverNotes: "Meeting after 4pm lab.",
      },
    });
    assert.equal(scheduleRes.status, 200);
    const schedJson = (await scheduleRes.json()) as { job: { jobStatus: string } };
    assert.equal(schedJson.job.jobStatus, JobStatus.HANDOVER_SCHEDULED);

    // Mismatched amount confirmation rejected
    const badAmountRes = await apiFetch(`/api/jobs/${jobId}/confirm-handover`, {
      method: "POST",
      cookie: clientCookie,
      body: { paymentMethod: "UPI", agreedAmountPaise: 10000 },
    });
    assert.equal(badAmountRes.status, 400);

    // Peer cannot confirm (404)
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobId}/confirm-handover`, {
          method: "POST",
          cookie: peerCookie,
          body: { paymentMethod: "UPI" },
        })
      ).status,
      404,
    );

    // Client confirms first -> stays AWAITING_MUTUAL_CONFIRMATION (never unilateral completion!)
    const clientConfirmRes = await apiFetch(`/api/jobs/${jobId}/confirm-handover`, {
      method: "POST",
      cookie: clientCookie,
      body: {
        paymentMethod: "UPI",
        agreedAmountPaise: 50000,
        note: "Inspected handwritten sheets and sent UPI payment.",
      },
    });
    assert.equal(clientConfirmRes.status, 200);
    const clientConfirmJson = (await clientConfirmRes.json()) as {
      mutualCompleted: boolean;
      job: { jobStatus: string };
    };
    assert.equal(clientConfirmJson.mutualCompleted, false);
    assert.equal(clientConfirmJson.job.jobStatus, JobStatus.AWAITING_MUTUAL_CONFIRMATION);

    // Duplicate client confirmation rejected (409)
    const dupClientRes = await apiFetch(`/api/jobs/${jobId}/confirm-handover`, {
      method: "POST",
      cookie: clientCookie,
      body: { paymentMethod: "UPI", agreedAmountPaise: 50000 },
    });
    assert.equal(dupClientRes.status, 409);

    // Maker confirms second -> COMPLETED!
    const makerConfirmRes = await apiFetch(`/api/jobs/${jobId}/confirm-handover`, {
      method: "POST",
      cookie: makerCookie,
      body: {
        paymentMethod: "UPI",
        agreedAmountPaise: 50000,
        note: "Handed over file and received ₹500 via UPI.",
      },
    });
    assert.equal(makerConfirmRes.status, 200);
    const makerConfirmJson = (await makerConfirmRes.json()) as {
      mutualCompleted: boolean;
      job: { jobStatus: string; handoverConfirmations: unknown[] };
    };
    assert.equal(makerConfirmJson.mutualCompleted, true);
    assert.equal(makerConfirmJson.job.jobStatus, JobStatus.COMPLETED);
    assert.equal(makerConfirmJson.job.handoverConfirmations.length, 2);

    // Two-sided reviews & duplicate review guard
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobId}/reviews`, {
          method: "POST",
          cookie: clientCookie,
          body: { rating: 5, comment: "Neat handwriting and smooth library handover." },
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobId}/reviews`, {
          method: "POST",
          cookie: clientCookie,
          body: { rating: 4, comment: "Duplicate attempt." },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobId}/reviews`, {
          method: "POST",
          cookie: makerCookie,
          body: { rating: 5, comment: "Prompt inspection and instant UPI transfer." },
        })
      ).status,
      201,
    );
  });

  void it("handles Disputes with Evidence, Counterparty Response, No-Show Records, Warnings, Restrictions & Blocks", async () => {
    const jobId = await createAwardedJob(`CAD Drawing Sheets ${RUN_ID}`, 60000);
    await apiFetch(`/api/jobs/${jobId}/start`, { method: "POST", cookie: makerCookie });

    // Client raises MAKER_NO_SHOW dispute with PNG evidence
    const dspFd = new FormData();
    dspFd.append("reasonCategory", "MAKER_NO_SHOW");
    dspFd.append("reason", "Maker did not arrive at canteen handover spot after 45 minutes wait.");
    dspFd.append("evidenceNotes", "Screenshot of chat meetup message.");
    dspFd.append(
      "evidence",
      new Blob([new Uint8Array(makePngBuffer())], { type: "image/png" }),
      "meetup-proof.png",
    );

    const openDspRes = await apiFetch(`/api/disputes/jobs/${jobId}`, {
      method: "POST",
      cookie: clientCookie,
      formData: dspFd,
    });
    assert.equal(openDspRes.status, 201);
    const { dispute } = (await openDspRes.json()) as {
      dispute: {
        id: string;
        status: string;
        reasonCategory: string;
        evidenceAttachments: Array<{ id: string; downloadUrl: string }>;
      };
    };
    assert.equal(dispute.reasonCategory, "MAKER_NO_SHOW");
    assert.equal(dispute.evidenceAttachments.length, 1);

    // Job is now DISPUTED and cannot be silently completed or cancelled
    const jobDuringDispute = await apiFetch(`/api/jobs/${jobId}`, { cookie: clientCookie });
    assert.equal(
      ((await jobDuringDispute.json()) as { job: { jobStatus: string } }).job.jobStatus,
      JobStatus.DISPUTED,
    );

    const cancelBlockedRes = await apiFetch(`/api/jobs/${jobId}/cancellations`, {
      method: "POST",
      cookie: clientCookie,
      body: { reason: "Trying to silently cancel while disputed." },
    });
    assert.equal(cancelBlockedRes.status, 409);

    // Evidence attachment authorization: client & admin allowed (200), peer denied (404)
    const dlPath = dispute.evidenceAttachments[0]!.downloadUrl;
    assert.equal((await apiFetch(dlPath, { cookie: clientCookie })).status, 200);
    assert.equal((await apiFetch(dlPath, { cookie: adminCookie })).status, 200);
    assert.equal((await apiFetch(dlPath, { cookie: peerCookie })).status, 404);

    // Maker submits counterparty response + PDF evidence
    const respFd = new FormData();
    respFd.append("response", "Train delay occurred, requested rescheduling 20 mins before.");
    respFd.append(
      "evidence",
      new Blob([new Uint8Array(makePdfBuffer())], { type: "application/pdf" }),
      "delay-ticket.pdf",
    );
    const respondRes = await apiFetch(`/api/disputes/${dispute.id}/respond`, {
      method: "POST",
      cookie: makerCookie,
      formData: respFd,
    });
    assert.equal(respondRes.status, 200);

    // Admin resolves dispute + issues warning + records verified no-show + temporarily restricts Maker
    const resolveRes = await apiFetch(`/api/admin/platform/disputes/${dispute.id}/resolve`, {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        status: "RESOLVED",
        decision: "JOB_CANCELLED",
        targetJobStatus: "CANCELLED",
        resolutionNote: "Verified handover no-show; job cancelled and 3-day restriction applied.",
        issueWarningForUserId: makerId,
        warningReason: "Repeated uncommunicated handover delay.",
        recordNoShowForUserId: makerId,
        noShowNotes: "Verified client wait & missed meetup window.",
        restrictUserId: makerId,
        restrictDays: 3,
        restrictionReason: "Temporary cooling-off period after verified no-show.",
      },
    });
    assert.equal(resolveRes.status, 200);

    // Restricted maker cannot submit new bids (403 ACCOUNT_RESTRICTED)
    const openReqFd = new FormData();
    openReqFd.append("title", `New Restricted Check ${RUN_ID}`);
    openReqFd.append("description", "Testing restriction guard on marketplace bidding.");
    openReqFd.append("category", AssignmentCategory.NOTES_PREPARATION);
    openReqFd.append("budgetPaise", "30000");
    openReqFd.append("deadline", futureIso(72));
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: clientCookie,
      formData: openReqFd,
    });
    assert.equal(reqRes.status, 201);
    const { request: freshReq } = (await reqRes.json()) as { request: { id: string } };

    const blockedBidRes = await apiFetch(`/api/assignment-requests/${freshReq.id}/bids`, {
      method: "POST",
      cookie: makerCookie,
      body: {
        proposedPricePaise: 28000,
        message: "Restricted maker trying to place a new bid right now.",
      },
    });
    assert.equal(blockedBidRes.status, 403);

    // Verified track record on public profile shows 1 completed job + 1 verified no-show
    const makerProfRes = await apiFetch(`/api/profiles/${makerUsername}`, { cookie: clientCookie });
    assert.equal(makerProfRes.status, 200);
    const makerProfJson = (await makerProfRes.json()) as {
      profile: {
        trustStats: { completedJobsCount: number; cancelledJobsCount: number; noShowCount: number };
      };
    };
    assert.equal(makerProfJson.profile.trustStats.completedJobsCount, 1);
    assert.equal(makerProfJson.profile.trustStats.cancelledJobsCount, 1);
    assert.equal(makerProfJson.profile.trustStats.noShowCount, 1);

    // User Block & Unblock enforces direct messaging + bid isolation
    const blockRes = await apiFetch(`/api/profiles/${peerUsername}/block`, {
      method: "POST",
      cookie: clientCookie,
      body: { reason: "Testing block behavior" },
    });
    assert.equal(blockRes.status, 201);

    const blockedDmRes = await apiFetch("/api/messages/conversations/direct", {
      method: "POST",
      cookie: peerCookie,
      body: { recipientUserId: clientId },
    });
    assert.equal(blockedDmRes.status, 403);

    const blockedPeerBidRes = await apiFetch(`/api/assignment-requests/${freshReq.id}/bids`, {
      method: "POST",
      cookie: peerCookie,
      body: {
        proposedPricePaise: 25000,
        message: "Peer trying to bid on requester who blocked them.",
      },
    });
    assert.equal(blockedPeerBidRes.status, 403);

    const unblockRes = await apiFetch(`/api/profiles/${peerUsername}/block`, {
      method: "DELETE",
      cookie: clientCookie,
    });
    assert.equal(unblockRes.status, 200);

    // Verify client public profile also resolves
    const clientProfRes = await apiFetch(`/api/profiles/${clientUsername}`, {
      cookie: peerCookie,
    });
    assert.equal(clientProfRes.status, 200);
  });
});
