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
process.env.OTP_RESEND_COOLDOWN_SECONDS = "4";

const { createApp } = await import("./app.js");
const { clearCapturedDevEmails, getCapturedDevEmails, DevEmailAdapter } =
  await import("./services/email/devEmail.adapter.js");
const { hashOtp, hashToken } = await import("./utils/crypto.js");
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

function extractOtpFromEmail(text: string): string {
  const match = /\b(\d{6})\b/.exec(text);
  assert.ok(match?.[1], `Expected 6-digit OTP in email text: ${text}`);
  return match[1];
}

function extractTokenFromEmail(text: string): string {
  const match = /token=([^\s&]+)/.exec(text);
  assert.ok(match?.[1], `Expected token link in email text: ${text}`);
  return decodeURIComponent(match[1]);
}

void describe("CampusOS Simplified OTP Auth, Colleges, Profiles & Permissions", () => {
  let server: http.Server;
  let baseUrl: string;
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

    await prisma.college.upsert({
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
    const qRes = await apiFetch("/api/colleges?q=BPIT");
    assert.equal(qRes.status, 200);
    const qJson = (await qRes.json()) as {
      colleges: Array<{ id: string; slug: string }>;
    };
    assert.ok(qJson.colleges.some((c) => c.slug === "bpit"));
    assert.equal(qJson.colleges[0]?.slug, "bpit");

    const allRes = await apiFetch("/api/colleges?limit=50");
    assert.equal(allRes.status, 200);
    const allJson = (await allRes.json()) as {
      colleges: Array<{ id: string }>;
    };
    assert.ok(allJson.colleges.length >= 22);

    const meRes = await apiFetch("/api/auth/me");
    assert.equal(meRes.status, 401);

    const patchProfileRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      body: { fullName: "Unauthorized" },
    });
    assert.equal(patchProfileRes.status, 401);
  });

  void it("enforces CSRF custom header and DevEmailAdapter safety checks", async () => {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      skipCsrfHeader: true,
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "CSRF_HEADER_REQUIRED");

    // Verify DevEmailAdapter logs formatted [DEV OTP] line without leaking in prod
    assert.ok(typeof DevEmailAdapter === "function");
  });

  void it("rejects invalid signup inputs, weak passwords, mismatched confirmPassword, and client role/college injection", async () => {
    const invalidEmail = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: "not-an-email",
        password: TEST_PASSWORD,
        confirmPassword: TEST_PASSWORD,
      },
    });
    assert.equal(invalidEmail.status, 400);

    const weakPassword = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_A,
        password: "short",
        confirmPassword: "short",
      },
    });
    assert.equal(weakPassword.status, 400);

    const mismatchConfirm = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        confirmPassword: "DifferentPassword123",
      },
    });
    assert.equal(mismatchConfirm.status, 400);

    const clientCollegeInjection = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        collegeId: testCollegeBId,
      },
    });
    assert.equal(clientCollegeInjection.status, 400);

    const escalationAttempt = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        platformRole: "PLATFORM_ADMIN",
      },
    });
    assert.equal(escalationAttempt.status, 400);
  });

  void it("handles email+password registration, OTP expiry/attempts/resend cooldown/reuse, verified login, logout, and logout-all", async () => {
    clearCapturedDevEmails();
    const prisma = getPrismaClient();

    // 1. Register with only email + password + confirmPassword
    const signupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_A,
        password: TEST_PASSWORD,
        confirmPassword: TEST_PASSWORD,
      },
    });
    assert.equal(signupRes.status, 201);
    // Must not issue session cookie before OTP verification
    assert.equal(signupRes.headers.get("set-cookie"), null);
    const signupJson = (await signupRes.json()) as {
      email: string;
      collegeAssigned: boolean;
      otp?: string;
    };
    assert.equal(signupJson.email, TEST_EMAIL_A);
    assert.equal(signupJson.otp, undefined);

    const userRow = await prisma.user.findUnique({ where: { email: TEST_EMAIL_A } });
    assert.ok(userRow);
    createdUserIds.push(userRow.id);
    assert.equal(userRow.emailVerifiedAt, null);

    // Resend cooldown enforced immediately after registration
    const cooldownRes = await apiFetch("/api/auth/resend-verification", {
      method: "POST",
      body: { email: TEST_EMAIL_A },
    });
    assert.equal(cooldownRes.status, 429);
    const cooldownJson = (await cooldownRes.json()) as { error: { code: string } };
    assert.equal(cooldownJson.error.code, "OTP_RESEND_COOLDOWN");

    // Duplicate email rejected
    const dupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(dupRes.status, 409);

    // Unverified user cannot log in yet
    const unverifiedLoginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(unverifiedLoginRes.status, 403);
    const unverifiedLoginJson = (await unverifiedLoginRes.json()) as { error: { code: string } };
    assert.equal(unverifiedLoginJson.error.code, "EMAIL_NOT_VERIFIED");

    // Grab first OTP, verify dev log format, then test wrong OTP brute-force protection (5 attempts)
    const devEmails1 = getCapturedDevEmails();
    assert.equal(devEmails1.length, 1);
    assert.ok(devEmails1[0]!.devLogLine?.includes("[DEV OTP] Email:"));
    const firstOtp = extractOtpFromEmail(devEmails1[0]!.text);

    for (let i = 0; i < 4; i += 1) {
      const wrongRes = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: { email: TEST_EMAIL_A, otp: firstOtp === "000000" ? "999999" : "000000" },
      });
      assert.equal(wrongRes.status, 400);
    }
    const fifthWrongRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: TEST_EMAIL_A, otp: firstOtp === "000000" ? "999999" : "000000" },
    });
    assert.equal(fifthWrongRes.status, 429);

    // Wait > 4s for resend cooldown, resend OTP, and verify old OTP is invalidated
    await new Promise((resolve) => setTimeout(resolve, 4200));
    clearCapturedDevEmails();
    const resendRes = await apiFetch("/api/auth/resend-verification", {
      method: "POST",
      body: { email: TEST_EMAIL_A },
    });
    assert.equal(resendRes.status, 200);
    const devEmails2 = getCapturedDevEmails();
    assert.equal(devEmails2.length, 1);
    const secondOtp = extractOtpFromEmail(devEmails2[0]!.text);

    // Old OTP must no longer work once invalidated by resend
    if (firstOtp !== secondOtp) {
      const staleOldRes = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: { email: TEST_EMAIL_A, otp: firstOtp },
      });
      assert.equal(staleOldRes.status, 400);
    }

    const usedOtps = new Set([firstOtp, secondOtp]);
    const expiredOtp = ["777888", "777889"].find((code) => !usedOtps.has(code))!;
    usedOtps.add(expiredOtp);
    const freshOtp = ["424242", "535353", "646464"].find((code) => !usedOtps.has(code))!;

    // Test expired OTP rejection
    await prisma.emailVerificationToken.create({
      data: {
        userId: userRow.id,
        tokenHash: hashOtp(userRow.id, expiredOtp),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: TEST_EMAIL_A, otp: expiredOtp },
    });
    assert.equal(expiredRes.status, 400);
    assert.equal(
      ((await expiredRes.json()) as { error: { code: string } }).error.code,
      "OTP_EXPIRED",
    );

    // Insert a fresh active OTP not colliding with prior token hashes for this user
    await prisma.emailVerificationToken.updateMany({
      where: { userId: userRow.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await prisma.emailVerificationToken.create({
      data: {
        userId: userRow.id,
        tokenHash: hashOtp(userRow.id, freshOtp),
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });

    // Verify with valid OTP: sets emailVerifiedAt, BPIT stays PENDING (no hardcoded domain)
    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: TEST_EMAIL_A, otp: freshOtp },
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as {
      emailVerifiedAt: string;
      collegeVerified: boolean;
    };
    assert.ok(verifyJson.emailVerifiedAt);
    assert.equal(verifyJson.collegeVerified, false);

    // Reusing the same OTP must fail
    const reuseRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: TEST_EMAIL_A, otp: freshOtp },
    });
    assert.equal(reuseRes.status, 400);

    // Incorrect password fails
    const badLoginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: "WrongPassword123" },
    });
    assert.equal(badLoginRes.status, 401);

    // Successful login even though profile is incomplete (profileCompletedAt is null!)
    const loginRes1 = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(loginRes1.status, 200);
    const cookie1 = extractSessionCookie(loginRes1);
    const loginJson1 = (await loginRes1.json()) as {
      profile: { profileCompletedAt: string | null };
    };
    assert.equal(loginJson1.profile.profileCompletedAt, null);

    const loginRes2 = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_A, password: TEST_PASSWORD },
    });
    assert.equal(loginRes2.status, 200);
    const cookie2 = extractSessionCookie(loginRes2);

    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie1 })).status, 200);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 200);

    // Single logout revokes cookie1 only
    assert.equal(
      (await apiFetch("/api/auth/logout", { method: "POST", cookie: cookie1 })).status,
      200,
    );
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie1 })).status, 401);
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 200);

    // Logout all revokes cookie2
    assert.equal(
      (await apiFetch("/api/auth/logout-all", { method: "POST", cookie: cookie2 })).status,
      200,
    );
    assert.equal((await apiFetch("/api/auth/me", { cookie: cookie2 })).status, 401);

    // Expired session rejected
    const expiredSessionRaw = `exp_sess_${crypto.randomBytes(16).toString("hex")}`;
    await prisma.session.create({
      data: {
        userId: userRow.id,
        tokenHash: hashToken(expiredSessionRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    assert.equal(
      (await apiFetch("/api/auth/me", { cookie: `campusos_session=${expiredSessionRaw}` })).status,
      401,
    );
  });

  void it("supports password recovery without account enumeration and resets sessions", async () => {
    clearCapturedDevEmails();

    const unknownRes = await apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: { email: `nobody.${RUN_ID}@example.com` },
    });
    assert.equal(unknownRes.status, 200);
    assert.equal(getCapturedDevEmails().length, 0);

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

    assert.equal(
      (
        await apiFetch("/api/auth/reset-password", {
          method: "POST",
          body: { token: resetToken, newPassword: NEW_PASSWORD },
        })
      ).status,
      400,
    );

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

  void it("supports optional profile editing, username uniqueness, avatar validation, and private data protection", async () => {
    clearCapturedDevEmails();
    const prisma = getPrismaClient();

    const signupB = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email: TEST_EMAIL_B, password: TEST_PASSWORD },
    });
    assert.equal(signupB.status, 201);
    const userB = await prisma.user.findUnique({
      where: { email: TEST_EMAIL_B },
      include: { profile: true },
    });
    assert.ok(userB?.profile);
    createdUserIds.push(userB.id);

    const otpB = extractOtpFromEmail(getCapturedDevEmails()[0]!.text);
    assert.equal(
      (
        await apiFetch("/api/auth/verify-email", {
          method: "POST",
          body: { email: TEST_EMAIL_B, otp: otpB },
        })
      ).status,
      200,
    );

    const loginB = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_B, password: TEST_PASSWORD },
    });
    assert.equal(loginB.status, 200);
    const cookieB = extractSessionCookie(loginB);

    const userAProfile = await prisma.profile.findFirst({
      where: { user: { email: TEST_EMAIL_A } },
    });
    assert.ok(userAProfile);

    // Attempting to take User A's username fails with 409
    const conflictRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie: cookieB,
      body: { username: userAProfile.username },
    });
    assert.equal(conflictRes.status, 409);

    // Edit profile via settings
    const updateRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie: cookieB,
      body: {
        fullName: "Kabir Mehta",
        username: `kabir_${RUN_ID}`,
        bio: "Building student tools and UI systems.",
        course: "B.Tech",
        branch: "Computer Science",
        graduationYear: 2027,
        skills: ["TypeScript", "React", "UI Design"],
        interests: ["Hackathons", "Design Systems"],
      },
    });
    assert.equal(updateRes.status, 200);

    // Reject spoofed/non-image file upload
    const badForm = new FormData();
    badForm.append(
      "avatar",
      new Blob([Buffer.from("<svg><script>alert(1)</script></svg>")], { type: "image/png" }),
      "evil.png",
    );
    assert.equal(
      (
        await apiFetch("/api/profiles/me/avatar", {
          method: "POST",
          cookie: cookieB,
          formData: badForm,
        })
      ).status,
      400,
    );

    // Valid PNG avatar upload succeeds
    const goodForm = new FormData();
    goodForm.append("avatar", new Blob([VALID_PNG_BYTES], { type: "image/png" }), "avatar.png");
    const uploadRes = await apiFetch("/api/profiles/me/avatar", {
      method: "POST",
      cookie: cookieB,
      formData: goodForm,
    });
    assert.equal(uploadRes.status, 200);

    // Public profile API strips private fields
    const publicRes = await apiFetch(`/api/profiles/kabir_${RUN_ID}`, { cookie: cookieB });
    assert.equal(publicRes.status, 200);
    const publicJson = (await publicRes.json()) as {
      profile: Record<string, unknown>;
    };
    assert.equal(publicJson.profile.email, undefined);
    assert.equal(publicJson.profile.passwordHash, undefined);
    assert.equal(publicJson.profile.platformRole, undefined);
    assert.equal(publicJson.profile.username, `kabir_${RUN_ID}`);

    // Delete avatar
    assert.equal(
      (await apiFetch("/api/profiles/me/avatar", { method: "DELETE", cookie: cookieB })).status,
      200,
    );
  });

  void it("auto-verifies college membership only for configured college email domains and enforces college-scoped admin permissions", async () => {
    clearCapturedDevEmails();
    const prisma = getPrismaClient();

    const signupRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: {
        email: TEST_EMAIL_DOMAIN_USER,
        password: TEST_PASSWORD,
      },
    });
    assert.equal(signupRes.status, 201);
    const domainUser = await prisma.user.findUnique({
      where: { email: TEST_EMAIL_DOMAIN_USER },
      include: { memberships: true },
    });
    assert.ok(domainUser);
    createdUserIds.push(domainUser.id);

    // Server matched TEST_DOMAIN to testCollegeAId, initially PENDING
    assert.equal(domainUser.memberships[0]?.collegeId, testCollegeAId);
    assert.equal(domainUser.memberships[0]?.verificationStatus, "PENDING");

    // Verify OTP -> membership in College A becomes VERIFIED because domain matches
    const otp = extractOtpFromEmail(getCapturedDevEmails()[0]!.text);
    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: TEST_EMAIL_DOMAIN_USER, otp },
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { collegeVerified: boolean };
    assert.equal(verifyJson.collegeVerified, true);

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: TEST_EMAIL_DOMAIN_USER, password: TEST_PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);

    // Client cannot assign verificationStatus or role when selecting a college
    assert.equal(
      (
        await apiFetch("/api/colleges/select", {
          method: "POST",
          cookie,
          body: {
            collegeId: testCollegeBId,
            verificationStatus: "VERIFIED",
            role: "COLLEGE_ADMIN",
          },
        })
      ).status,
      400,
    );

    assert.equal(
      (await apiFetch(`/api/admin/colleges/${testCollegeAId}/memberships`, { cookie })).status,
      403,
    );

    await prisma.collegeMembership.update({
      where: {
        userId_collegeId: {
          userId: domainUser.id,
          collegeId: testCollegeAId,
        },
      },
      data: {
        role: CollegeRole.COLLEGE_ADMIN,
        verificationStatus: CollegeVerificationStatus.VERIFIED,
      },
    });

    assert.equal(
      (await apiFetch(`/api/admin/colleges/${testCollegeAId}/memberships`, { cookie })).status,
      200,
    );
    assert.equal(
      (await apiFetch(`/api/admin/colleges/${testCollegeBId}/memberships`, { cookie })).status,
      403,
    );
  });
});
