import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";

// Load repo .env when running locally if DATABASE_URL is not already injected (e.g. CI).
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
const { hashToken } = await import("./utils/crypto.js");
const { CollegeRole, CollegeVerificationStatus, disconnectDatabase, getPrismaClient } =
  await import("@campus-os/database");

const RUN_ID = crypto.randomBytes(4).toString("hex");
const TEST_EMAIL_A = `phase2.a.${RUN_ID}@example.com`;
const TEST_EMAIL_B = `phase2.b.${RUN_ID}@example.com`;
const TEST_DOMAIN = `campus-test-${RUN_ID}.edu`;
const TEST_EMAIL_DOMAIN_USER = `verified.${RUN_ID}@${TEST_DOMAIN}`;
const TEST_PASSWORD = "CampusPassword123";
const NEW_PASSWORD = "UpdatedPassword456";

// Valid 1x1 transparent PNG
const VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  const cookiePair = setCookie.split(";")[0];
  assert.ok(cookiePair, "Expected cookie name=value pair");
  return cookiePair;
}

function extractTokenFromEmail(text: string): string {
  const match = /token=([^\s&]+)/.exec(text);
  assert.ok(match?.[1], `Expected token link in email text: ${text}`);
  return decodeURIComponent(match[1]);
}

void describe("CampusOS Phase 2 Auth, Colleges, Profiles & Permissions", () => {
  let server: http.Server;
  let baseUrl: string;
  let bpitCollegeId: string;
  let testCollegeAId: string;
  let testCollegeBId: string;
  const createdUserIds: string[] = [];
  const createdCollegeIds: string[] = [];

  async function apiFetch(
    pathname: string,
    options: {
      method?: string;
      cookie?: string;
      body?: unknown;
      formData?: FormData;
      skipCsrfHeader?: boolean;
    } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (!options.skipCsrfHeader) {
      headers["X-CampusOS-Request"] = "1";
    }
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

  before(async () => {
    const prisma = getPrismaClient();

    // Ensure BPIT seed exists even on a fresh CI database
    const bpit = await prisma.college.upsert({
      where: { slug: "bpit" },
      update: { isActive: true },
      create: {
        name: "Bhagwan Parshuram Institute of Technology",
        slug: "bpit",
        shortName: "BPIT",
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
      },
    });
    bpitCollegeId = bpit.id;

    // Create two isolated test colleges for domain verification & college-admin scoping tests
    const collegeA = await prisma.college.create({
      data: {
        name: `Test Institute Alpha ${RUN_ID}`,
        slug: `test-alpha-${RUN_ID}`,
        shortName: `ALPHA-${RUN_ID}`,
        isActive: true,
        emailDomains: {
          create: {
            domain: TEST_DOMAIN,
            isActive: true,
          },
        },
      },
    });
    testCollegeAId = collegeA.id;
    createdCollegeIds.push(collegeA.id);

    const collegeB = await prisma.college.create({
      data: {
        name: `Test Institute Beta ${RUN_ID}`,
        slug: `test-beta-${RUN_ID}`,
        shortName: `BETA-${RUN_ID}`,
        isActive: true,
      },
    });
    testCollegeBId = collegeB.id;
    createdCollegeIds.push(collegeB.id);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    clearCapturedDevEmails();
  });

  after(async () => {
    const prisma = getPrismaClient();

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({
        where: { id: { in: createdCollegeIds } },
      });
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

  void it("supports college search, university matching, pagination, and rejects unauthenticated protected routes", async () => {
    // Backwards-compatible ?q= parameter
    const qRes = await apiFetch("/api/colleges?q=BPIT");
    assert.equal(qRes.status, 200);
    const qJson = (await qRes.json()) as {
      colleges: Array<{ id: string; slug: string; shortName: string | null }>;
      pagination: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasMore: boolean;
      };
    };
    assert.ok(qJson.colleges.some((c) => c.slug === "bpit"));
    assert.equal(qJson.colleges[0]?.slug, "bpit");

    // Empty search returns seeded Delhi colleges without duplicates
    const allRes = await apiFetch("/api/colleges?limit=50");
    assert.equal(allRes.status, 200);
    const allJson = (await allRes.json()) as {
      colleges: Array<{ id: string; slug: string; name: string; university?: string | null }>;
      pagination: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasMore: boolean;
      };
    };
    assert.ok(
      allJson.colleges.length >= 22,
      `Expected >= 22 seeded colleges, got ${allJson.colleges.length}`,
    );
    const uniqueIds = new Set(allJson.colleges.map((c) => c.id));
    assert.equal(uniqueIds.size, allJson.colleges.length);

    // Search by short names (BPIT, DTU, NSUT, MAIT)
    for (const [term, expectedSlug] of [
      ["BPIT", "bpit"],
      ["DTU", "dtu"],
      ["NSUT", "nsut"],
      ["MAIT", "mait"],
    ] as const) {
      const res = await apiFetch(`/api/colleges?search=${encodeURIComponent(term)}`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { colleges: Array<{ slug: string }> };
      assert.equal(
        body.colleges[0]?.slug,
        expectedSlug,
        `Expected ${expectedSlug} first for ${term}`,
      );
    }

    // Case-insensitive partial & city/university search
    const delhiRes = await apiFetch("/api/colleges?search=delhi&limit=50");
    assert.equal(delhiRes.status, 200);
    const delhiJson = (await delhiRes.json()) as { colleges: Array<{ slug: string }> };
    const delhiSlugs = new Set(delhiJson.colleges.map((c) => c.slug));
    for (const slug of ["bpit", "dtu", "nsut", "iiit-delhi", "du", "srcc"]) {
      assert.ok(delhiSlugs.has(slug), `Expected ${slug} in Delhi search results`);
    }

    const ipuRes = await apiFetch("/api/colleges?search=ipu");
    assert.equal(ipuRes.status, 200);
    const ipuJson = (await ipuRes.json()) as { colleges: Array<{ slug: string }> };
    const ipuSlugs = new Set(ipuJson.colleges.map((c) => c.slug));
    assert.ok(ipuSlugs.has("bpit"));
    assert.ok(ipuSlugs.has("mait"));

    // Pagination
    const page1Res = await apiFetch("/api/colleges?limit=5&page=1");
    const page2Res = await apiFetch("/api/colleges?limit=5&page=2");
    assert.equal(page1Res.status, 200);
    assert.equal(page2Res.status, 200);
    const page1 = (await page1Res.json()) as {
      colleges: Array<{ id: string }>;
      pagination: { hasMore: boolean; page: number; limit: number };
    };
    const page2 = (await page2Res.json()) as {
      colleges: Array<{ id: string }>;
      pagination: { page: number; limit: number };
    };
    assert.equal(page1.colleges.length, 5);
    assert.equal(page2.colleges.length, 5);
    assert.equal(page1.pagination.hasMore, true);
    const p1Ids = new Set(page1.colleges.map((c) => c.id));
    assert.ok(
      page2.colleges.every((c) => !p1Ids.has(c.id)),
      "Paginated pages must not overlap",
    );

    const meRes = await apiFetch("/api/auth/me");
    assert.equal(meRes.status, 401);

    const patchProfileRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      body: { fullName: "Unauthorized" },
    });
    assert.equal(patchProfileRes.status, 401);
  });

  void it("enforces CSRF custom header on state-changing requests", async () => {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      skipCsrfHeader: true,
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "CSRF_HEADER_REQUIRED");
  });

  void it("rejects invalid signup inputs, weak passwords, invalid college, and client role escalation", async () => {
    const invalidEmail = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Aarav Test",
        email: "not-an-email",
        password: TEST_PASSWORD,
        collegeId: bpitCollegeId,
      },
    });
    assert.equal(invalidEmail.status, 400);

    const weakPassword = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Aarav Test",
        email: TEST_EMAIL_A,
        password: "short",
        collegeId: bpitCollegeId,
      },
    });
    assert.equal(weakPassword.status, 400);

    const invalidCollege = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Aarav Test",
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        collegeId: "non-existent-college-id",
      },
    });
    assert.equal(invalidCollege.status, 400);

    const escalationAttempt = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Aarav Test",
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        collegeId: bpitCollegeId,
        platformRole: "PLATFORM_ADMIN",
      },
    });
    assert.equal(escalationAttempt.status, 400);
  });

  void it("handles full signup, duplicate email, email verification separation, token reuse/expiry, login, logout, and logout-all", async () => {
    clearCapturedDevEmails();

    const signupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Riya Sharma",
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        collegeId: bpitCollegeId,
        username: `riya_${RUN_ID}`,
      },
    });
    assert.equal(signupRes.status, 201);
    const cookie1 = extractSessionCookie(signupRes);
    const signupJson = (await signupRes.json()) as {
      user: { id: string; email: string; emailVerifiedAt: string | null; passwordHash?: string };
      profile: { username: string };
      memberships: Array<{ collegeId: string; verificationStatus: string }>;
    };
    createdUserIds.push(signupJson.user.id);

    assert.equal(signupJson.user.email, TEST_EMAIL_A);
    assert.equal(signupJson.user.emailVerifiedAt, null);
    assert.equal(signupJson.user.passwordHash, undefined);
    assert.equal(signupJson.memberships[0]?.verificationStatus, "PENDING");

    // Duplicate email rejected
    const dupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Riya Duplicate",
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        collegeId: bpitCollegeId,
      },
    });
    assert.equal(dupRes.status, 409);

    // Grab captured verification token
    const devEmails = getCapturedDevEmails();
    assert.ok(devEmails.length >= 1);
    const verifyToken = extractTokenFromEmail(devEmails[0]!.text);

    // Verify email: emailVerifiedAt becomes set, BPIT stays PENDING (no hardcoded domain)
    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { token: verifyToken },
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as {
      emailVerifiedAt: string;
      collegeVerified: boolean;
    };
    assert.ok(verifyJson.emailVerifiedAt);
    assert.equal(verifyJson.collegeVerified, false);

    // Reusing the same verification token must fail
    const reuseRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { token: verifyToken },
    });
    assert.equal(reuseRes.status, 400);
    const reuseJson = (await reuseRes.json()) as { error: { code: string } };
    assert.equal(reuseJson.error.code, "VERIFICATION_TOKEN_USED");

    // Expired verification token must fail
    const prisma = getPrismaClient();
    const expiredRawToken = `expired_${RUN_ID}_${crypto.randomBytes(8).toString("hex")}`;
    await prisma.emailVerificationToken.create({
      data: {
        userId: signupJson.user.id,
        tokenHash: hashToken(expiredRawToken),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { token: expiredRawToken },
    });
    assert.equal(expiredRes.status, 400);
    const expiredJson = (await expiredRes.json()) as { error: { code: string } };
    assert.equal(expiredJson.error.code, "VERIFICATION_TOKEN_EXPIRED");

    // Incorrect password fails
    const badLoginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: "WrongPassword123" },
    });
    assert.equal(badLoginRes.status, 401);

    // Successful login creates a second session
    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie2 = extractSessionCookie(loginRes);

    // Both sessions work
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie1 })).status, 200);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 200);

    // Single logout invalidates cookie1 only
    const logoutRes = await apiFetch("/api/auth/logout", { method: "POST", cookie: cookie1 });
    assert.equal(logoutRes.status, 200);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie1 })).status, 401);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 200);

    // Login again for session3, then logout-all revokes both cookie2 and cookie3
    const loginRes2 = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    const cookie3 = extractSessionCookie(loginRes2);
    const logoutAllRes = await apiFetch("/api/auth/logout-all", {
      method: "POST",
      cookie: cookie3,
    });
    assert.equal(logoutAllRes.status, 200);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 401);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie3 })).status, 401);

    // Expired session rejected
    const expiredSessionRaw = `exp_sess_${crypto.randomBytes(16).toString("hex")}`;
    await prisma.session.create({
      data: {
        userId: signupJson.user.id,
        tokenHash: hashToken(expiredSessionRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredSessionRes = await apiFetch("/api/auth/me", {
      cookie: `campusos_session=${expiredSessionRaw}`,
    });
    assert.equal(expiredSessionRes.status, 401);
  });

  void it("supports password recovery without account enumeration and resets sessions", async () => {
    clearCapturedDevEmails();

    // Non-existent email returns generic 200
    const unknownRes = await apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: { email: `nobody.${RUN_ID}@example.com` },
    });
    assert.equal(unknownRes.status, 200);
    assert.equal(getCapturedDevEmails().length, 0);

    // Existing user receives reset token
    const knownRes = await apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: { email: TEST_EMAIL_A },
    });
    assert.equal(knownRes.status, 200);
    const emails = getCapturedDevEmails();
    assert.equal(emails.length, 1);
    const resetToken = extractTokenFromEmail(emails[0]!.text);

    const resetRes = await apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: { token: resetToken, newPassword: NEW_PASSWORD },
    });
    assert.equal(resetRes.status, 200);

    // Reusing reset token fails
    const reuseResetRes = await apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: { token: resetToken, newPassword: NEW_PASSWORD },
    });
    assert.equal(reuseResetRes.status, 400);

    // Old password fails, new password works
    assert.equal(
      (
        await apiFetch("/api/auth/login", {
          method: "POST",
          body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await apiFetch("/api/auth/login", {
          method: "POST",
          body: { email: TEST_EMAIL_A, password: NEW_PASSWORD },
        })
      ).status,
      200,
    );
  });

  void it("supports profile editing, username uniqueness, avatar validation, and private data protection", async () => {
    const signupB = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Kabir Mehta",
        email: TEST_EMAIL_B,
        password: TEST_PASSWORD,
        collegeId: bpitCollegeId,
        username: `kabir_${RUN_ID}`,
      },
    });
    assert.equal(signupB.status, 201);
    const cookieB = extractSessionCookie(signupB);
    const jsonB = (await signupB.json()) as { user: { id: string } };
    createdUserIds.push(jsonB.user.id);

    // Attempting to take User A's username fails with 409
    const conflictRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie: cookieB,
      body: { username: `riya_${RUN_ID}` },
    });
    assert.equal(conflictRes.status, 409);

    // Edit profile & complete onboarding
    const updateRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie: cookieB,
      body: {
        fullName: "Kabir Mehta",
        bio: "Building student tools and UI systems.",
        course: "B.Tech",
        branch: "Computer Science",
        graduationYear: 2027,
        skills: ["TypeScript", "React", "UI Design"],
        interests: ["Hackathons", "Design Systems"],
        completeOnboarding: true,
      },
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = (await updateRes.json()) as {
      profile: {
        course: string;
        graduationYear: number;
        skills: string[];
        profileCompletedAt: string | null;
      };
    };
    assert.equal(updatedJson.profile.course, "B.Tech");
    assert.equal(updatedJson.profile.graduationYear, 2027);
    assert.deepEqual(updatedJson.profile.skills, ["TypeScript", "React", "UI Design"]);
    assert.ok(updatedJson.profile.profileCompletedAt);

    // Reject spoofed/non-image file upload
    const badForm = new FormData();
    badForm.append(
      "avatar",
      new Blob([Buffer.from("<svg><script>alert(1)</script></svg>")], { type: "image/png" }),
      "evil.png",
    );
    const badUploadRes = await apiFetch("/api/profiles/me/avatar", {
      method: "POST",
      cookie: cookieB,
      formData: badForm,
    });
    assert.equal(badUploadRes.status, 400);

    // Valid PNG avatar upload succeeds
    const goodForm = new FormData();
    goodForm.append("avatar", new Blob([VALID_PNG_BYTES], { type: "image/png" }), "avatar.png");
    const uploadRes = await apiFetch("/api/profiles/me/avatar", {
      method: "POST",
      cookie: cookieB,
      formData: goodForm,
    });
    assert.equal(uploadRes.status, 200);
    const uploadJson = (await uploadRes.json()) as {
      profile: { profileImageUrl: string | null };
    };
    assert.ok(uploadJson.profile.profileImageUrl?.includes("/uploads/avatars/"));

    // Public profile page API returns public fields only (no email, passwordHash, sessions, etc.)
    const publicRes = await apiFetch(`/api/profiles/kabir_${RUN_ID}`, { cookie: cookieB });
    assert.equal(publicRes.status, 200);
    const publicJson = (await publicRes.json()) as {
      profile: Record<string, unknown>;
    };
    assert.equal(publicJson.profile.email, undefined);
    assert.equal(publicJson.profile.passwordHash, undefined);
    assert.equal(publicJson.profile.platformRole, undefined);
    assert.equal(publicJson.profile.accountStatus, undefined);
    assert.equal(publicJson.profile.username, `kabir_${RUN_ID}`);

    // Delete avatar removes URL cleanly
    const deleteAvatarRes = await apiFetch("/api/profiles/me/avatar", {
      method: "DELETE",
      cookie: cookieB,
    });
    assert.equal(deleteAvatarRes.status, 200);
    const deletedAvatarJson = (await deleteAvatarRes.json()) as {
      profile: { profileImageUrl: string | null };
    };
    assert.equal(deletedAvatarJson.profile.profileImageUrl, null);
  });

  void it("auto-verifies college membership only for configured college email domains and enforces college-scoped admin permissions", async () => {
    clearCapturedDevEmails();

    // Register user with email matching testCollegeA's configured domain
    const signupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Ananya Verma",
        email: TEST_EMAIL_DOMAIN_USER,
        password: TEST_PASSWORD,
        collegeId: testCollegeAId,
        username: `ananya_${RUN_ID}`,
      },
    });
    assert.equal(signupRes.status, 201);
    const cookie = extractSessionCookie(signupRes);
    const signupJson = (await signupRes.json()) as {
      user: { id: string };
      memberships: Array<{ id: string; verificationStatus: string }>;
    };
    createdUserIds.push(signupJson.user.id);

    // Before email verification, college membership is still PENDING
    assert.equal(signupJson.memberships[0]?.verificationStatus, "PENDING");

    // Client cannot assign verificationStatus or role when selecting a college
    const spoofSelectRes = await apiFetch("/api/colleges/select", {
      method: "POST",
      cookie,
      body: {
        collegeId: testCollegeBId,
        verificationStatus: "VERIFIED",
        role: "COLLEGE_ADMIN",
      },
    });
    assert.equal(spoofSelectRes.status, 400);

    // Verify email -> membership in College A becomes VERIFIED because domain matches
    const token = extractTokenFromEmail(getCapturedDevEmails()[0]!.text);
    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { token },
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { collegeVerified: boolean };
    assert.equal(verifyJson.collegeVerified, true);

    // Student cannot access college admin endpoint
    const studentAdminRes = await apiFetch(`/api/admin/colleges/${testCollegeAId}/memberships`, {
      cookie,
    });
    assert.equal(studentAdminRes.status, 403);

    // Promote user to COLLEGE_ADMIN for College A in DB to verify college scoping
    const prisma = getPrismaClient();
    await prisma.collegeMembership.update({
      where: {
        userId_collegeId: {
          userId: signupJson.user.id,
          collegeId: testCollegeAId,
        },
      },
      data: {
        role: CollegeRole.COLLEGE_ADMIN,
        verificationStatus: CollegeVerificationStatus.VERIFIED,
      },
    });

    // College A admin can list College A memberships
    const ownCollegeAdminRes = await apiFetch(`/api/admin/colleges/${testCollegeAId}/memberships`, {
      cookie,
    });
    assert.equal(ownCollegeAdminRes.status, 200);

    // College A admin CANNOT access College B memberships
    const crossCollegeAdminRes = await apiFetch(
      `/api/admin/colleges/${testCollegeBId}/memberships`,
      { cookie },
    );
    assert.equal(crossCollegeAdminRes.status, 403);
  });
});
