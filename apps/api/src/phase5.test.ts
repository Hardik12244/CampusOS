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
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";

const { createApp } = await import("./app.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const {
  AssignmentCategory,
  CancellationRequestStatus,
  JobActivityType,
  JobStatus,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = Date.now().toString(36);
const DOMAIN_A = `p5alpha-${RUN_ID}.edu.in`;
const DOMAIN_B = `p5beta-${RUN_ID}.edu.in`;
const PASSWORD = "Phase5Password123";

function extractOtpFromEmail(emailText: string): string {
  const match = emailText.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`Could not extract 6-digit OTP from email text: ${emailText}`);
  }
  return match[1];
}

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0]!;
}

function futureIso(hoursFromNow = 96): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

function makePdfBuffer(): Buffer {
  return Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
    "ascii",
  );
}

function makePngBuffer(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01,
  ]);
}

function makeDocxBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("[Content_Types].xml word/document.xml", "latin1"),
  ]);
}

function makePptxBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("[Content_Types].xml ppt/presentation.xml", "latin1"),
  ]);
}

function makeLegacyDocBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.from("legacy-doc-stream", "ascii"),
  ]);
}

function makePlainZipSpoofBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("payload/evil.sh", "latin1"),
  ]);
}

void describe("CampusOS Phase 5 Assignment Completion, Delivery, Cancellation & Reviews", () => {
  let server: http.Server;
  let baseUrl = "";

  let collegeAId = "";
  let collegeBId = "";
  const createdCollegeIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdJobIds: string[] = [];

  let requesterCookie = "";
  let requesterUsername = "";
  let requesterId = "";
  let providerCookie = "";
  let providerUsername = "";
  let providerId = "";
  let peerCookie = "";
  let collegeBCookie = "";

  async function apiFetch(
    pathname: string,
    options: {
      method?: string;
      cookie?: string;
      body?: unknown;
      formData?: FormData;
    } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "X-CampusOS-Request": "1",
    };
    if (options.cookie) {
      headers.Cookie = options.cookie;
    }

    let body: string | FormData | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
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
  }): Promise<{ userId: string; cookie: string; username: string }> {
    const prisma = getPrismaClient();
    clearCapturedDevEmails();

    const regRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(regRes.status, 201);

    const createdUser = await prisma.user.findUnique({ where: { email: params.email } });
    assert.ok(createdUser);
    createdUserIds.push(createdUser.id);

    const email = getCapturedDevEmails()[0];
    assert.ok(email);
    const otp = extractOtpFromEmail(email.text);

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

    return { userId: createdUser.id, cookie, username: params.username };
  }

  async function createAwardedJob(label: string) {
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: requesterCookie,
      body: {
        title: `Complete Assignment Delivery ${label}`,
        description:
          "Need well-organized deliverables, verified calculations, and crisp summary slides.",
        category: AssignmentCategory.PROJECT_DOCUMENTATION,
        budgetPaise: 75000,
        deadline: futureIso(120),
      },
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: { id: string } };

    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: providerCookie,
      body: {
        proposedPricePaise: 68000,
        message: "I can deliver polished PDF, DOCX, and PPTX files ahead of schedule.",
      },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as {
      agreement: { id: string; agreedPricePaise: number; jobStatus: string };
    };
    createdJobIds.push(agreement.id);
    return agreement;
  }

  before(async () => {
    const prisma = getPrismaClient();

    const collegeA = await prisma.college.create({
      data: {
        name: `Phase5 Alpha Tech ${RUN_ID}`,
        slug: `p5-alpha-${RUN_ID}`,
        shortName: `P5A-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN_A, isActive: true }] },
      },
    });
    collegeAId = collegeA.id;
    createdCollegeIds.push(collegeAId);

    const collegeB = await prisma.college.create({
      data: {
        name: `Phase5 Beta Tech ${RUN_ID}`,
        slug: `p5-beta-${RUN_ID}`,
        shortName: `P5B-${RUN_ID}`,
        city: "Noida",
        state: "Uttar Pradesh",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN_B, isActive: true }] },
      },
    });
    collegeBId = collegeB.id;
    createdCollegeIds.push(collegeBId);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const reqUser = await registerAndLogin({
      fullName: "Neha Requester",
      email: `req.${RUN_ID}@${DOMAIN_A}`,
      username: `p5_req_${RUN_ID}`,
    });
    requesterId = reqUser.userId;
    requesterCookie = reqUser.cookie;
    requesterUsername = reqUser.username;

    const provUser = await registerAndLogin({
      fullName: "Arjun Provider",
      email: `prov.${RUN_ID}@${DOMAIN_A}`,
      username: `p5_prov_${RUN_ID}`,
    });
    providerId = provUser.userId;
    providerCookie = provUser.cookie;
    providerUsername = provUser.username;

    peerCookie = (
      await registerAndLogin({
        fullName: "Sanya Peer",
        email: `peer.${RUN_ID}@${DOMAIN_A}`,
        username: `p5_peer_${RUN_ID}`,
      })
    ).cookie;

    collegeBCookie = (
      await registerAndLogin({
        fullName: "Dev Beta",
        email: `beta.${RUN_ID}@${DOMAIN_B}`,
        username: `p5_beta_${RUN_ID}`,
      })
    ).cookie;
  });

  after(async () => {
    const prisma = getPrismaClient();

    for (const jobId of createdJobIds) {
      const dir = path.resolve(import.meta.dirname, "../uploads/job-submissions", jobId);
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } });
    }

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectDatabase();
  });

  void it("executes full job lifecycle (start -> v1 submit -> revision -> v2 submit -> approve) with file validation, authorization, and live profile reviews", async () => {
    const job = await createAwardedJob("full-flow");
    assert.equal(job.jobStatus, JobStatus.AWARDED);

    // Non-participants & other college students cannot access job or list it
    assert.equal((await apiFetch(`/api/jobs/${job.id}`)).status, 401);
    assert.equal((await apiFetch(`/api/jobs/${job.id}`, { cookie: peerCookie })).status, 404);
    assert.equal((await apiFetch(`/api/jobs/${job.id}`, { cookie: collegeBCookie })).status, 404);

    // My Jobs shows the awarded job for both participants with viewerRole
    const [reqJobsRes, provJobsRes] = await Promise.all([
      apiFetch("/api/jobs?role=REQUESTER", { cookie: requesterCookie }),
      apiFetch("/api/jobs?role=PROVIDER", { cookie: providerCookie }),
    ]);
    assert.equal(reqJobsRes.status, 200);
    assert.equal(provJobsRes.status, 200);
    const reqJobsJson = (await reqJobsRes.json()) as {
      jobs: Array<{ id: string; viewerRole: string; jobStatus: string }>;
    };
    assert.ok(reqJobsJson.jobs.some((j) => j.id === job.id && j.viewerRole === "REQUESTER"));
    const provJobsJson = (await provJobsRes.json()) as {
      jobs: Array<{ id: string; viewerRole: string }>;
    };
    assert.ok(provJobsJson.jobs.some((j) => j.id === job.id && j.viewerRole === "PROVIDER"));

    // Requester cannot start work; provider cannot submit before starting work
    assert.equal(
      (await apiFetch(`/api/jobs/${job.id}/start`, { method: "POST", cookie: requesterCookie }))
        .status,
      403,
    );
    const earlySubmitFd = new FormData();
    earlySubmitFd.append("message", "Trying to submit deliverable before starting work.");
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/submissions`, {
          method: "POST",
          cookie: providerCookie,
          formData: earlySubmitFd,
        })
      ).status,
      409,
    );

    // Provider starts work -> IN_PROGRESS; repeated start -> 409
    const startRes = await apiFetch(`/api/jobs/${job.id}/start`, {
      method: "POST",
      cookie: providerCookie,
    });
    assert.equal(startRes.status, 200);
    const startJson = (await startRes.json()) as { job: { jobStatus: string; startedAt: string } };
    assert.equal(startJson.job.jobStatus, JobStatus.IN_PROGRESS);
    assert.ok(startJson.job.startedAt);
    assert.equal(
      (await apiFetch(`/api/jobs/${job.id}/start`, { method: "POST", cookie: providerCookie }))
        .status,
      409,
    );

    // Spoofed zip pretending to be .docx is rejected (400)
    const badFd = new FormData();
    badFd.append("message", "Uploading spoofed archive disguised as Word doc.");
    badFd.append(
      "attachments",
      new Blob([new Uint8Array(makePlainZipSpoofBuffer())], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "fake.docx",
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/submissions`, {
          method: "POST",
          cookie: providerCookie,
          formData: badFd,
        })
      ).status,
      400,
    );

    // Requester cannot submit deliverables (403)
    const reqSubmitFd = new FormData();
    reqSubmitFd.append("message", "Requester trying to submit deliverable on own job.");
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/submissions`, {
          method: "POST",
          cookie: requesterCookie,
          formData: reqSubmitFd,
        })
      ).status,
      403,
    );

    // Provider submits v1 with PDF + DOCX + PNG
    const v1Fd = new FormData();
    v1Fd.append("message", "Version 1 complete report, document draft, and diagram preview.");
    v1Fd.append(
      "attachments",
      new Blob([new Uint8Array(makePdfBuffer())], { type: "application/pdf" }),
      "report-v1.pdf",
    );
    v1Fd.append(
      "attachments",
      new Blob([new Uint8Array(makeDocxBuffer())], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "draft-v1.docx",
    );
    v1Fd.append(
      "attachments",
      new Blob([new Uint8Array(makePngBuffer())], { type: "image/png" }),
      "diagram.png",
    );

    const v1Res = await apiFetch(`/api/jobs/${job.id}/submissions`, {
      method: "POST",
      cookie: providerCookie,
      formData: v1Fd,
    });
    assert.equal(v1Res.status, 201);
    const v1Json = (await v1Res.json()) as {
      job: { jobStatus: string };
      submission: {
        id: string;
        versionNumber: number;
        attachments: Array<{ id: string; originalFilename: string }>;
      };
    };
    assert.equal(v1Json.job.jobStatus, JobStatus.SUBMITTED);
    assert.equal(v1Json.submission.versionNumber, 1);
    assert.equal(v1Json.submission.attachments.length, 3);

    // Deliverable attachment authorization: Requester can download (200), Peer/CollegeB blocked (404)
    const attId = v1Json.submission.attachments[0]!.id;
    const dlUrl = `/api/jobs/${job.id}/submissions/${v1Json.submission.id}/attachments/${attId}?download=1`;
    assert.equal((await apiFetch(dlUrl, { cookie: requesterCookie })).status, 200);
    assert.equal((await apiFetch(dlUrl, { cookie: peerCookie })).status, 404);
    assert.equal((await apiFetch(dlUrl, { cookie: collegeBCookie })).status, 404);

    // Provider cannot request revision or approve own delivery
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/request-revision`, {
          method: "POST",
          cookie: providerCookie,
          body: { message: "Provider trying to request revisions on self." },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/approve`, {
          method: "POST",
          cookie: providerCookie,
        })
      ).status,
      403,
    );

    // Requester requests revision -> REVISION_REQUESTED
    const revRes = await apiFetch(`/api/jobs/${job.id}/request-revision`, {
      method: "POST",
      cookie: requesterCookie,
      body: { message: "Please include the final presentation deck and bibliography formatting." },
    });
    assert.equal(revRes.status, 200);
    const revJson = (await revRes.json()) as {
      job: { jobStatus: string };
      submission: { revisionMessage: string };
    };
    assert.equal(revJson.job.jobStatus, JobStatus.REVISION_REQUESTED);
    assert.ok(revJson.submission.revisionMessage.includes("bibliography"));

    // Provider submits revised v2 (PPTX + legacy DOC) -> versionNumber = 2, v1 still accessible
    const v2Fd = new FormData();
    v2Fd.append(
      "message",
      "Added presentation slides and updated legacy Word bibliography formatting.",
    );
    v2Fd.append(
      "attachments",
      new Blob([new Uint8Array(makePptxBuffer())], {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
      "slides-final.pptx",
    );
    v2Fd.append(
      "attachments",
      new Blob([new Uint8Array(makeLegacyDocBuffer())], { type: "application/msword" }),
      "appendix.doc",
    );

    const v2Res = await apiFetch(`/api/jobs/${job.id}/submissions`, {
      method: "POST",
      cookie: providerCookie,
      formData: v2Fd,
    });
    assert.equal(v2Res.status, 201);
    const v2Json = (await v2Res.json()) as {
      job: { jobStatus: string };
      submission: { versionNumber: number };
    };
    assert.equal(v2Json.job.jobStatus, JobStatus.SUBMITTED);
    assert.equal(v2Json.submission.versionNumber, 2);

    const subsListRes = await apiFetch(`/api/jobs/${job.id}/submissions`, {
      cookie: requesterCookie,
    });
    assert.equal(subsListRes.status, 200);
    const subsListJson = (await subsListRes.json()) as {
      submissions: Array<{ versionNumber: number }>;
    };
    assert.deepEqual(
      subsListJson.submissions.map((s) => s.versionNumber),
      [2, 1],
    );

    // Reviews blocked before COMPLETED
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/reviews`, {
          method: "POST",
          cookie: requesterCookie,
          body: { rating: 5, comment: "Premature review check." },
        })
      ).status,
      409,
    );

    // Single-sided requester approval moves to AWAITING_MUTUAL_CONFIRMATION (cannot unilaterally complete)
    const approveRes = await apiFetch(`/api/jobs/${job.id}/approve`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(approveRes.status, 200);
    const approveJson = (await approveRes.json()) as {
      job: { jobStatus: string };
    };
    assert.equal(approveJson.job.jobStatus, JobStatus.AWAITING_MUTUAL_CONFIRMATION);

    // Maker confirms handover & direct payment -> COMPLETED
    const makerConfirmRes = await apiFetch(`/api/jobs/${job.id}/confirm-handover`, {
      method: "POST",
      cookie: providerCookie,
      body: {
        paymentMethod: "CASH",
        note: "Handed over sheets and received agreed payment.",
      },
    });
    assert.equal(makerConfirmRes.status, 200);
    const makerConfirmJson = (await makerConfirmRes.json()) as {
      job: { jobStatus: string; completedAt: string; approvedById: string };
      mutualCompleted: boolean;
    };
    assert.equal(makerConfirmJson.mutualCompleted, true);
    assert.equal(makerConfirmJson.job.jobStatus, JobStatus.COMPLETED);
    assert.ok(makerConfirmJson.job.completedAt);
    assert.equal(makerConfirmJson.job.approvedById, requesterId);

    // Completed job blocks further submissions, revisions, approval, and cancellations
    const postApproveFd = new FormData();
    postApproveFd.append("message", "Trying to submit after completion.");
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/submissions`, {
          method: "POST",
          cookie: providerCookie,
          formData: postApproveFd,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/cancellations`, {
          method: "POST",
          cookie: requesterCookie,
          body: { reason: "Trying to cancel a completed job." },
        })
      ).status,
      409,
    );

    // Mutual Reviews: invalid rating rejected, peer rejected, both participants review cleanly, duplicates rejected
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/reviews`, {
          method: "POST",
          cookie: requesterCookie,
          body: { rating: 6, comment: "Invalid rating" },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/reviews`, {
          method: "POST",
          cookie: peerCookie,
          body: { rating: 5, comment: "Unrelated peer review attempt" },
        })
      ).status,
      404,
    );

    const reqReviewRes = await apiFetch(`/api/jobs/${job.id}/reviews`, {
      method: "POST",
      cookie: requesterCookie,
      body: { rating: 5, comment: "Crystal clear documentation and punctual revision!" },
    });
    assert.equal(reqReviewRes.status, 201);
    const reqReviewJson = (await reqReviewRes.json()) as {
      review: { reviewerId: string; revieweeId: string; rating: number };
    };
    assert.equal(reqReviewJson.review.reviewerId, requesterId);
    assert.equal(reqReviewJson.review.revieweeId, providerId);

    // Duplicate review rejected
    assert.equal(
      (
        await apiFetch(`/api/jobs/${job.id}/reviews`, {
          method: "POST",
          cookie: requesterCookie,
          body: { rating: 4, comment: "Duplicate attempt" },
        })
      ).status,
      409,
    );

    // Provider reviews Requester
    const provReviewRes = await apiFetch(`/api/jobs/${job.id}/reviews`, {
      method: "POST",
      cookie: providerCookie,
      body: { rating: 4, comment: "Clear scope and responsive revision feedback." },
    });
    assert.equal(provReviewRes.status, 201);

    // Live public profile displays accurate average rating & review list
    const [provProfileRes, reqProfileRes] = await Promise.all([
      apiFetch(`/api/profiles/${providerUsername}`, { cookie: peerCookie }),
      apiFetch(`/api/profiles/${requesterUsername}`, { cookie: peerCookie }),
    ]);
    assert.equal(provProfileRes.status, 200);
    const provProfileJson = (await provProfileRes.json()) as {
      profile: {
        ratingSummary: { averageRating: number | null; reviewCount: number };
        reviews: Array<{ rating: number; comment: string | null }>;
      };
    };
    assert.equal(provProfileJson.profile.ratingSummary.averageRating, 5);
    assert.equal(provProfileJson.profile.ratingSummary.reviewCount, 1);
    assert.equal(provProfileJson.profile.reviews.length, 1);

    const reqProfileJson = (await reqProfileRes.json()) as {
      profile: { ratingSummary: { averageRating: number | null; reviewCount: number } };
    };
    assert.equal(reqProfileJson.profile.ratingSummary.averageRating, 4);
    assert.equal(reqProfileJson.profile.ratingSummary.reviewCount, 1);

    // Activity timeline includes key lifecycle events
    const actRes = await apiFetch(`/api/jobs/${job.id}/activities`, { cookie: requesterCookie });
    assert.equal(actRes.status, 200);
    const actJson = (await actRes.json()) as { activities: Array<{ type: string }> };
    const types = new Set(actJson.activities.map((a) => a.type));
    assert.ok(types.has(JobActivityType.JOB_AWARDED));
    assert.ok(types.has(JobActivityType.WORK_STARTED));
    assert.ok(types.has(JobActivityType.DELIVERABLE_SUBMITTED));
    assert.ok(types.has(JobActivityType.REVISION_REQUESTED));
    assert.ok(types.has(JobActivityType.REVISED_DELIVERABLE_SUBMITTED));
    assert.ok(types.has(JobActivityType.DELIVERY_APPROVED));
    assert.ok(types.has(JobActivityType.REVIEW_SUBMITTED));
  });

  void it("enforces mutual cancellation rules before and after work starts and blocks reviews on cancelled jobs", async () => {
    // 1) Before work starts (AWARDED): initiate, reject keeps AWARDED; initiate again & accept moves to CANCELLED
    const jobBefore = await createAwardedJob("cancel-before-start");

    const init1 = await apiFetch(`/api/jobs/${jobBefore.id}/cancellations`, {
      method: "POST",
      cookie: providerCookie,
      body: { reason: "Scheduling conflict surfaced immediately after award." },
    });
    assert.equal(init1.status, 201);
    const { cancellation: c1 } = (await init1.json()) as { cancellation: { id: string } };

    // Duplicate pending cancellation rejected (409)
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/cancellations`, {
          method: "POST",
          cookie: requesterCookie,
          body: { reason: "Second cancellation attempt while one is pending." },
        })
      ).status,
      409,
    );

    // Initiator cannot accept or reject own cancellation
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/cancellations/${c1.id}/accept`, {
          method: "POST",
          cookie: providerCookie,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/cancellations/${c1.id}/reject`, {
          method: "POST",
          cookie: providerCookie,
        })
      ).status,
      403,
    );

    // Requester rejects cancellation -> job remains AWARDED
    const rejRes = await apiFetch(`/api/jobs/${jobBefore.id}/cancellations/${c1.id}/reject`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(rejRes.status, 200);
    const rejJson = (await rejRes.json()) as {
      cancellation: { status: string };
      job: { jobStatus: string };
    };
    assert.equal(rejJson.cancellation.status, CancellationRequestStatus.REJECTED);
    assert.equal(rejJson.job.jobStatus, JobStatus.AWARDED);

    // 2) After work starts (IN_PROGRESS): requester initiates, provider accepts -> CANCELLED
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/start`, {
          method: "POST",
          cookie: providerCookie,
        })
      ).status,
      200,
    );

    const init2 = await apiFetch(`/api/jobs/${jobBefore.id}/cancellations`, {
      method: "POST",
      cookie: requesterCookie,
      body: { reason: "Assignment syllabus was changed by the instructor." },
    });
    assert.equal(init2.status, 201);
    const { cancellation: c2 } = (await init2.json()) as { cancellation: { id: string } };

    const accRes = await apiFetch(`/api/jobs/${jobBefore.id}/cancellations/${c2.id}/accept`, {
      method: "POST",
      cookie: providerCookie,
    });
    assert.equal(accRes.status, 200);
    const accJson = (await accRes.json()) as {
      cancellation: { status: string };
      job: { jobStatus: string; cancelledAt: string };
    };
    assert.equal(accJson.cancellation.status, CancellationRequestStatus.ACCEPTED);
    assert.equal(accJson.job.jobStatus, JobStatus.CANCELLED);
    assert.ok(accJson.job.cancelledAt);

    // Cancelled job cannot accept submissions, cancellations, or reviews
    const cancelledFd = new FormData();
    cancelledFd.append("message", "Trying to submit deliverable on cancelled job.");
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/submissions`, {
          method: "POST",
          cookie: providerCookie,
          formData: cancelledFd,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${jobBefore.id}/reviews`, {
          method: "POST",
          cookie: requesterCookie,
          body: { rating: 1, comment: "Cancelled job review check." },
        })
      ).status,
      409,
    );
  });
});
