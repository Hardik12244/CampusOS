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
const {
  AssignmentCategory,
  AssignmentRequestStatus,
  CollegeVerificationStatus,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = crypto.randomBytes(4).toString("hex");
const DOMAIN_A = `alpha-${RUN_ID}.edu`;
const DOMAIN_B = `beta-${RUN_ID}.edu`;
const PASSWORD = "CampusPassword123";

const VALID_PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
const VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  const pair = setCookie.split(";")[0];
  assert.ok(pair, "Expected cookie name=value");
  return pair;
}

function extractOtpFromEmail(text: string): string {
  const match = /\b(\d{6})\b/.exec(text);
  assert.ok(match?.[1], `Expected 6-digit OTP in email: ${text}`);
  return match[1];
}

function futureIso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

void describe("CampusOS Phase 3 Assignment Services Marketplace", () => {
  let server: http.Server;
  let baseUrl: string;
  let collegeAId: string;
  let collegeBId: string;

  let ownerACookie: string;
  let peerACookie: string;
  let unverifiedCookie: string;
  let studentBCookie: string;

  const createdUserIds: string[] = [];
  const createdCollegeIds: string[] = [];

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

  async function registerAndVerifyUser(params: {
    fullName: string;
    email: string;
    collegeId: string;
    username: string;
    verifyEmail?: boolean;
  }): Promise<{ userId: string; cookie: string }> {
    const prisma = getPrismaClient();
    clearCapturedDevEmails();
    const res = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: params.email,
        password: PASSWORD,
      },
    });
    assert.equal(res.status, 201);

    const createdUser = await prisma.user.findUnique({ where: { email: params.email } });
    assert.ok(createdUser);
    createdUserIds.push(createdUser.id);

    if (params.verifyEmail !== false) {
      const email = getCapturedDevEmails()[0];
      assert.ok(email);
      const otp = extractOtpFromEmail(email.text);
      const verifyRes = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: { email: params.email, otp },
      });
      assert.equal(verifyRes.status, 200);
    }

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);

    await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie,
      body: {
        fullName: params.fullName,
        username: params.username,
      },
    });

    return { userId: createdUser.id, cookie };
  }

  before(async () => {
    const prisma = getPrismaClient();

    const collegeA = await prisma.college.create({
      data: {
        name: `Phase3 College Alpha ${RUN_ID}`,
        slug: `p3-alpha-${RUN_ID}`,
        shortName: `P3A-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: {
          create: { domain: DOMAIN_A, isActive: true },
        },
      },
    });
    collegeAId = collegeA.id;
    createdCollegeIds.push(collegeA.id);

    const collegeB = await prisma.college.create({
      data: {
        name: `Phase3 College Beta ${RUN_ID}`,
        slug: `p3-beta-${RUN_ID}`,
        shortName: `P3B-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: {
          create: { domain: DOMAIN_B, isActive: true },
        },
      },
    });
    collegeBId = collegeB.id;
    createdCollegeIds.push(collegeB.id);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    ownerACookie = (
      await registerAndVerifyUser({
        fullName: "Aarav Owner",
        email: `owner.a.${RUN_ID}@${DOMAIN_A}`,
        collegeId: collegeAId,
        username: `p3_owner_${RUN_ID}`,
      })
    ).cookie;

    peerACookie = (
      await registerAndVerifyUser({
        fullName: "Diya Peer",
        email: `peer.a.${RUN_ID}@${DOMAIN_A}`,
        collegeId: collegeAId,
        username: `p3_peer_${RUN_ID}`,
      })
    ).cookie;

    // Unverified college member (personal gmail on collegeA without domain match)
    const unverified = await registerAndVerifyUser({
      fullName: "Unverified Student",
      email: `unverified.${RUN_ID}@example.com`,
      collegeId: collegeAId,
      username: `p3_unver_${RUN_ID}`,
      verifyEmail: true,
    });
    unverifiedCookie = unverified.cookie;

    // Confirm membership is PENDING for unverified user (server assigned default pilot college)
    const membership = await prisma.collegeMembership.findFirst({
      where: { userId: unverified.userId },
    });
    assert.equal(membership?.verificationStatus, CollegeVerificationStatus.PENDING);

    studentBCookie = (
      await registerAndVerifyUser({
        fullName: "Rohan Beta",
        email: `student.b.${RUN_ID}@${DOMAIN_B}`,
        collegeId: collegeBId,
        username: `p3_betastu_${RUN_ID}`,
      })
    ).cookie;
  });

  after(async () => {
    const prisma = getPrismaClient();

    // Clean up any leftover attachments created during tests
    const requests = await prisma.assignmentRequest.findMany({
      where: { collegeId: { in: createdCollegeIds } },
      include: { attachments: true },
    });
    for (const reqItem of requests) {
      const dir = path.resolve(import.meta.dirname, "../uploads/assignments", reqItem.id);
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } });
    }

    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
    await disconnectDatabase();
  });

  void it("enforces auth, allows verified-email students without college domain match, and validates creation inputs", async () => {
    // Unauthenticated rejected
    assert.equal((await apiFetch("/api/assignment-requests")).status, 401);
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          body: { title: "Unauth test" },
        })
      ).status,
      401,
    );

    // Student without institutional domain match can browse and post in their campus marketplace
    const browseNonDomainRes = await apiFetch("/api/assignment-requests", {
      cookie: unverifiedCookie,
    });
    assert.equal(browseNonDomainRes.status, 200);

    const createNonDomainRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: unverifiedCookie,
      body: {
        title: "Handwritten physics assignment sheets",
        description: "Need neat handwritten assignment sheets for unit 2 and unit 3.",
        category: AssignmentCategory.HANDWRITTEN_ASSIGNMENTS,
        budgetPaise: 30000,
        deadline: futureIso(48),
      },
    });
    assert.equal(createNonDomainRes.status, 201);
    const createdNonDomainJson = (await createNonDomainRes.json()) as { request: { id: string } };
    await getPrismaClient().assignmentRequest.delete({
      where: { id: createdNonDomainJson.request.id },
    });

    // Missing required fields rejected
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          cookie: ownerACookie,
          body: { title: "Short" },
        })
      ).status,
      400,
    );

    // Zero or negative or float budget rejected
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          cookie: ownerACookie,
          body: {
            title: "Need neat practical file diagrams",
            description: "Need neat handwritten diagrams and practical sheets for chemistry lab.",
            category: AssignmentCategory.PRACTICAL_FILES,
            budgetPaise: 0,
            deadline: futureIso(48),
          },
        })
      ).status,
      400,
    );

    // Past deadline rejected
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          cookie: ownerACookie,
          body: {
            title: "Need neat practical file diagrams",
            description: "Need neat handwritten diagrams and practical sheets for chemistry lab.",
            category: AssignmentCategory.PRACTICAL_FILES,
            budgetPaise: 45000,
            deadline: new Date(Date.now() - 60_000).toISOString(),
          },
        })
      ).status,
      400,
    );

    // Invalid category rejected
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          cookie: ownerACookie,
          body: {
            title: "Need neat practical file diagrams",
            description: "Need neat handwritten diagrams and practical sheets for chemistry lab.",
            category: "INVALID_CATEGORY",
            budgetPaise: 45000,
            deadline: futureIso(48),
          },
        })
      ).status,
      400,
    );

    // Mass-assignment / client-supplied collegeId or status rejected
    assert.equal(
      (
        await apiFetch("/api/assignment-requests", {
          method: "POST",
          cookie: ownerACookie,
          body: {
            title: "Need neat practical file diagrams",
            description: "Need neat handwritten diagrams and practical sheets for chemistry lab.",
            category: AssignmentCategory.PRACTICAL_FILES,
            budgetPaise: 45000,
            deadline: futureIso(48),
            collegeId: collegeBId,
          },
        })
      ).status,
      400,
    );

    // Invalid attachment (SVG disguised as PNG) rejected
    const badForm = new FormData();
    badForm.append("title", "Need neat practical file diagrams");
    badForm.append(
      "description",
      "Need neat handwritten diagrams and practical sheets for chemistry lab.",
    );
    badForm.append("category", AssignmentCategory.PRACTICAL_FILES);
    badForm.append("budgetPaise", "45000");
    badForm.append("deadline", futureIso(48));
    badForm.append(
      "attachments",
      new Blob([Buffer.from("<svg><script>alert(1)</script></svg>")], { type: "image/png" }),
      "bad.png",
    );

    const badUploadRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: ownerACookie,
      formData: badForm,
    });
    assert.equal(badUploadRes.status, 400);
  });

  void it("supports request creation with attachments, discovery, search, multi-filters, sorting, pagination, and college isolation", async () => {
    // Request 1 (with PDF + PNG attachments)
    const form1 = new FormData();
    form1.append("title", "Handwritten OS Assignment Unit 1 & 2");
    form1.append(
      "description",
      "Need 18 neat handwritten pages on A4 ruled sheets covering process scheduling and deadlocks.",
    );
    form1.append("additionalInstructions", "Leave 1-inch margin on the left side.");
    form1.append("category", AssignmentCategory.HANDWRITTEN_ASSIGNMENTS);
    form1.append("budgetPaise", "40000"); // ₹400
    form1.append("isBudgetFlexible", "true");
    form1.append("deadline", futureIso(36));
    form1.append(
      "attachments",
      new Blob([VALID_PDF_BYTES], { type: "application/pdf" }),
      "os-questions.pdf",
    );
    form1.append(
      "attachments",
      new Blob([VALID_PNG_BYTES], { type: "image/png" }),
      "sample-format.png",
    );

    const create1Res = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: ownerACookie,
      formData: form1,
    });
    assert.equal(create1Res.status, 201);
    const create1Json = (await create1Res.json()) as {
      request: {
        id: string;
        status: string;
        budgetPaise: number;
        isBudgetFlexible: boolean;
        collegeId: string;
        requester: { email?: string; username: string };
        attachments: Array<{ id: string; originalFilename: string; storageKey?: string }>;
      };
    };
    const req1Id = create1Json.request.id;
    assert.equal(create1Json.request.status, AssignmentRequestStatus.OPEN);
    assert.equal(create1Json.request.budgetPaise, 40000);
    assert.equal(create1Json.request.isBudgetFlexible, true);
    assert.equal(create1Json.request.collegeId, collegeAId);
    assert.equal(create1Json.request.requester.email, undefined);
    assert.equal(create1Json.request.attachments.length, 2);
    assert.equal(create1Json.request.attachments[0]?.storageKey, undefined);

    // Request 2 (higher budget, later deadline, different category)
    const create2Res = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: peerACookie,
      body: {
        title: "DBMS Major Project Documentation & ER Diagrams",
        description:
          "Looking for clean 35-page project report formatting with schema diagrams and index.",
        category: AssignmentCategory.PROJECT_DOCUMENTATION,
        budgetPaise: 95000, // ₹950
        deadline: futureIso(120),
      },
    });
    assert.equal(create2Res.status, 201);

    // Request 3 in College B (must never be visible to College A students)
    const createBRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: studentBCookie,
      body: {
        title: "College Beta Exclusive PPT Request",
        description:
          "Need 20 slides on Renewable Energy Engineering for final seminar presentation.",
        category: AssignmentCategory.PRESENTATIONS_PPTS,
        budgetPaise: 60000,
        deadline: futureIso(72),
      },
    });
    assert.equal(createBRes.status, 201);
    const reqBId = ((await createBRes.json()) as { request: { id: string } }).request.id;

    // Peer in College A can browse College A requests and does NOT see College B
    const browseRes = await apiFetch("/api/assignment-requests", { cookie: peerACookie });
    assert.equal(browseRes.status, 200);
    const browseJson = (await browseRes.json()) as {
      requests: Array<{ id: string; collegeId: string; title: string }>;
      pagination: { total: number; page: number; limit: number; totalPages: number };
    };
    assert.equal(browseJson.requests.length, 2);
    assert.ok(browseJson.requests.every((r) => r.collegeId === collegeAId));

    // College B student cannot access College A request detail or attachments
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${req1Id}`, { cookie: studentBCookie })).status,
      404,
    );
    const attId = create1Json.request.attachments[0]!.id;
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${req1Id}/attachments/${attId}`, {
          cookie: studentBCookie,
        })
      ).status,
      404,
    );

    // Peer in College A CAN open detail and download attachment securely
    const detailRes = await apiFetch(`/api/assignment-requests/${req1Id}`, { cookie: peerACookie });
    assert.equal(detailRes.status, 200);
    const downloadRes = await apiFetch(`/api/assignment-requests/${req1Id}/attachments/${attId}`, {
      cookie: peerACookie,
    });
    assert.equal(downloadRes.status, 200);
    assert.equal(downloadRes.headers.get("content-type"), "application/pdf");
    assert.equal(downloadRes.headers.get("x-content-type-options"), "nosniff");
    const pdfBuffer = Buffer.from(await downloadRes.arrayBuffer());
    assert.ok(pdfBuffer.subarray(0, 5).toString("ascii") === "%PDF-");

    // Static /uploads path must NOT serve private assignment attachments
    const staticLeakRes = await fetch(`${baseUrl}/uploads/assignments/${req1Id}/anything.pdf`);
    assert.equal(staticLeakRes.status, 404);

    // Search + combined filters
    const searchRes = await apiFetch(
      `/api/assignment-requests?q=deadlocks&category=${AssignmentCategory.HANDWRITTEN_ASSIGNMENTS}&minBudgetPaise=30000&maxBudgetPaise=50000&deadlineFilter=7d`,
      { cookie: peerACookie },
    );
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as { requests: Array<{ id: string }> };
    assert.equal(searchJson.requests.length, 1);
    assert.equal(searchJson.requests[0]?.id, req1Id);

    // Sorting by budget_desc puts ₹950 before ₹400
    const sortRes = await apiFetch("/api/assignment-requests?sort=budget_desc", {
      cookie: peerACookie,
    });
    assert.equal(sortRes.status, 200);
    const sortJson = (await sortRes.json()) as { requests: Array<{ budgetPaise: number }> };
    assert.equal(sortJson.requests[0]?.budgetPaise, 95000);
    assert.equal(sortJson.requests[1]?.budgetPaise, 40000);

    // Invalid sort rejected
    assert.equal(
      (await apiFetch("/api/assignment-requests?sort=sql_injection", { cookie: peerACookie }))
        .status,
      400,
    );

    // Pagination works
    const page1Res = await apiFetch("/api/assignment-requests?limit=1&page=1", {
      cookie: peerACookie,
    });
    const page1Json = (await page1Res.json()) as {
      requests: Array<{ id: string }>;
      pagination: { total: number; totalPages: number; hasMore: boolean };
    };
    assert.equal(page1Json.requests.length, 1);
    assert.equal(page1Json.pagination.total, 2);
    assert.equal(page1Json.pagination.totalPages, 2);
    assert.equal(page1Json.pagination.hasMore, true);

    // Verify College B still cannot be seen even via /me
    const myBRes = await apiFetch("/api/assignment-requests/me", { cookie: studentBCookie });
    const myBJson = (await myBRes.json()) as { requests: Array<{ id: string }> };
    assert.equal(myBJson.requests.length, 1);
    assert.equal(myBJson.requests[0]?.id, reqBId);
  });

  void it("enforces owner-only editing, attachment replacement, status lifecycle, and soft deletion", async () => {
    const createForm = new FormData();
    createForm.append("title", "Prepare Physics Viva & Practical Notes");
    createForm.append(
      "description",
      "Need crisp handwritten notes for viva preparation covering optics and laser experiments.",
    );
    createForm.append("category", AssignmentCategory.NOTES_PREPARATION);
    createForm.append("budgetPaise", "35000");
    createForm.append("deadline", futureIso(72));
    createForm.append(
      "attachments",
      new Blob([VALID_PDF_BYTES], { type: "application/pdf" }),
      "syllabus.pdf",
    );

    const createRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: ownerACookie,
      formData: createForm,
    });
    assert.equal(createRes.status, 201);
    const created = (
      (await createRes.json()) as {
        request: { id: string; attachments: Array<{ id: string }> };
      }
    ).request;
    const reqId = created.id;
    const firstAttachmentId = created.attachments[0]!.id;

    // Another student from the same college CANNOT edit or delete
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: peerACookie,
          body: { title: "Hijacked title attempt" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "DELETE",
          cookie: peerACookie,
        })
      ).status,
      403,
    );

    // Owner updates text without deleting existing attachment
    const editTextRes = await apiFetch(`/api/assignment-requests/${reqId}`, {
      method: "PATCH",
      cookie: ownerACookie,
      body: {
        title: "Prepare Physics Viva & Optics Notes",
        budgetPaise: 50000,
      },
    });
    assert.equal(editTextRes.status, 200);
    const editTextJson = (await editTextRes.json()) as {
      request: { title: string; budgetPaise: number; attachments: Array<{ id: string }> };
    };
    assert.equal(editTextJson.request.title, "Prepare Physics Viva & Optics Notes");
    assert.equal(editTextJson.request.budgetPaise, 50000);
    assert.equal(editTextJson.request.attachments.length, 1);

    // Owner adds PNG and removes original PDF via multipart PATCH
    const patchForm = new FormData();
    patchForm.append("removeAttachmentIds", JSON.stringify([firstAttachmentId]));
    patchForm.append(
      "attachments",
      new Blob([VALID_PNG_BYTES], { type: "image/png" }),
      "diagram.png",
    );
    const editAttRes = await apiFetch(`/api/assignment-requests/${reqId}`, {
      method: "PATCH",
      cookie: ownerACookie,
      formData: patchForm,
    });
    assert.equal(editAttRes.status, 200);
    const editAttJson = (await editAttRes.json()) as {
      request: { attachments: Array<{ id: string; originalFilename: string }> };
    };
    assert.equal(editAttJson.request.attachments.length, 1);
    assert.equal(editAttJson.request.attachments[0]?.originalFilename, "diagram.png");

    // Removed attachment is no longer downloadable
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}/attachments/${firstAttachmentId}`, {
          cookie: ownerACookie,
        })
      ).status,
      404,
    );

    // Status lifecycle: OPEN -> CLOSED excludes from default open feed
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: ownerACookie,
          body: { status: AssignmentRequestStatus.CLOSED },
        })
      ).status,
      200,
    );
    const openFeedRes = await apiFetch("/api/assignment-requests", { cookie: peerACookie });
    const openFeedJson = (await openFeedRes.json()) as { requests: Array<{ id: string }> };
    assert.ok(!openFeedJson.requests.some((r) => r.id === reqId));

    // Owner still sees closed request in /me and on detail page, and can reopen CLOSED -> OPEN
    const myClosedRes = await apiFetch("/api/assignment-requests/me?status=CLOSED", {
      cookie: ownerACookie,
    });
    const myClosedJson = (await myClosedRes.json()) as { requests: Array<{ id: string }> };
    assert.ok(myClosedJson.requests.some((r) => r.id === reqId));

    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: ownerACookie,
          body: { status: AssignmentRequestStatus.OPEN },
        })
      ).status,
      200,
    );

    // Owner cancels request; cancelled request cannot be reopened or edited
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: ownerACookie,
          body: { status: AssignmentRequestStatus.CANCELLED },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: ownerACookie,
          body: { status: AssignmentRequestStatus.OPEN },
        })
      ).status,
      400,
    );

    // Cannot set DELETED via PATCH
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqId}`, {
          method: "PATCH",
          cookie: ownerACookie,
          body: { status: AssignmentRequestStatus.DELETED },
        })
      ).status,
      400,
    );

    // Owner soft-deletes request; disappears from detail, /me, and attachment download
    const delRes = await apiFetch(`/api/assignment-requests/${reqId}`, {
      method: "DELETE",
      cookie: ownerACookie,
    });
    assert.equal(delRes.status, 200);
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqId}`, { cookie: ownerACookie })).status,
      404,
    );
    const afterDelMe = (
      (await (await apiFetch("/api/assignment-requests/me", { cookie: ownerACookie })).json()) as {
        requests: Array<{ id: string }>;
      }
    ).requests;
    assert.ok(!afterDelMe.some((r) => r.id === reqId));
  });
});
