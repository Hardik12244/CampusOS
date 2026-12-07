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
process.env.APP_URL ??= "http://localhost:3000";
process.env.API_PUBLIC_URL ??= "http://localhost:4000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
process.env.GOOGLE_CALLBACK_URL = "http://localhost:4000/api/auth/google/callback";
process.env.OAUTH_STATE_SECRET = "test-oauth-state-signing-secret";

const { createApp } = await import("./app.js");
const { hashPassword } = await import("./utils/crypto.js");
const {
  OAUTH_STATE_COOKIE_NAME,
  authenticateWithGoogleProfile,
  createGoogleAuthorizationFlow,
  parseAndVerifyOAuthStateCookie,
  verifyGoogleIdTokenString,
} = await import("./modules/auth/googleOAuth.service.js");
const {
  AccountStatus,
  CollegeRole,
  CollegeVerificationStatus,
  PlatformRole,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = crypto.randomBytes(4).toString("hex");
const RECOGNIZED_DOMAIN = `recognized-${RUN_ID}.edu.in`;

function extractCookiePair(response: Response, cookieName: string): string | null {
  const setCookies = response.headers.getSetCookie();
  for (const header of setCookies) {
    const pair = header.split(";")[0];
    if (pair?.startsWith(`${cookieName}=`)) {
      return pair;
    }
  }
  return null;
}

void describe("CampusOS Google OAuth Authentication & College Verification Separation", () => {
  let server: http.Server;
  let baseUrl: string;
  let recognizedCollegeId: string;
  let bpitCollegeId: string;
  const createdUserIds: string[] = [];
  const createdCollegeIds: string[] = [];

  before(async () => {
    const prisma = getPrismaClient();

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

    const recognizedCollege = await prisma.college.create({
      data: {
        name: `Recognized Google Test Campus ${RUN_ID}`,
        slug: `recognized-google-${RUN_ID}`,
        shortName: `REC-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: {
          create: {
            domain: RECOGNIZED_DOMAIN,
            isActive: true,
          },
        },
      },
    });
    recognizedCollegeId = recognizedCollege.id;
    createdCollegeIds.push(recognizedCollege.id);

    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    const prisma = getPrismaClient();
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

  void it("generates Google OAuth redirect with state, nonce, PKCE, and validates state cookie", async () => {
    const res = await fetch(`${baseUrl}/api/auth/google?mode=signup&next=/assignments`, {
      redirect: "manual",
    });
    assert.equal(res.status, 302);

    const location = res.headers.get("location");
    assert.ok(location, "Expected redirect Location header");
    const googleUrl = new URL(location);
    assert.equal(googleUrl.origin, "https://accounts.google.com");
    assert.equal(googleUrl.pathname, "/o/oauth2/v2/auth");
    assert.equal(
      googleUrl.searchParams.get("client_id"),
      "test-google-client-id.apps.googleusercontent.com",
    );
    assert.equal(googleUrl.searchParams.get("scope"), "openid email profile");
    assert.equal(googleUrl.searchParams.get("code_challenge_method"), "S256");
    assert.equal(googleUrl.searchParams.get("prompt"), "select_account");

    const stateParam = googleUrl.searchParams.get("state");
    assert.ok(stateParam, "Expected OAuth state param");
    assert.ok(googleUrl.searchParams.get("nonce"), "Expected OIDC nonce param");
    assert.ok(googleUrl.searchParams.get("code_challenge"), "Expected PKCE code_challenge");

    const stateCookiePair = extractCookiePair(res, OAUTH_STATE_COOKIE_NAME);
    assert.ok(stateCookiePair, "Expected signed OAuth state cookie");
    const rawCookieValue = stateCookiePair.slice(`${OAUTH_STATE_COOKIE_NAME}=`.length);

    const parsed = parseAndVerifyOAuthStateCookie(rawCookieValue, stateParam);
    assert.equal(parsed.mode, "signup");
    assert.equal(parsed.nextPath, "/assignments");

    assert.throws(
      () => parseAndVerifyOAuthStateCookie(rawCookieValue, "tampered-state"),
      /state mismatch/i,
    );
    assert.throws(
      () => parseAndVerifyOAuthStateCookie("tampered.signature", stateParam),
      /could not be verified/i,
    );
  });

  void it("handles Google OAuth cancellation and invalid state callbacks gracefully", async () => {
    const flow = createGoogleAuthorizationFlow({ mode: "signup", nextPath: "/assignments" });
    const stateCookie = `${OAUTH_STATE_COOKIE_NAME}=${flow.stateCookieValue}`;

    const cancelRes = await fetch(`${baseUrl}/api/auth/google/callback?error=access_denied`, {
      redirect: "manual",
      headers: { Cookie: stateCookie },
    });
    assert.equal(cancelRes.status, 302);
    const cancelLocation = cancelRes.headers.get("location");
    assert.ok(cancelLocation);
    const cancelUrl = new URL(cancelLocation);
    assert.equal(cancelUrl.pathname, "/signup");
    assert.equal(cancelUrl.searchParams.get("oauth_error"), "cancelled");

    const invalidStateRes = await fetch(
      `${baseUrl}/api/auth/google/callback?code=fake-code&state=wrong-state`,
      {
        redirect: "manual",
        headers: { Cookie: stateCookie },
      },
    );
    assert.equal(invalidStateRes.status, 302);
    const invalidUrl = new URL(invalidStateRes.headers.get("location")!);
    assert.equal(invalidUrl.pathname, "/signup");
    assert.equal(invalidUrl.searchParams.get("oauth_error"), "invalid_state");
  });

  void it("validates Google ID token nonce and email_verified claims on backend", async () => {
    const mockClientNonceMismatch = {
      verifyIdToken: () =>
        Promise.resolve({
          getPayload: () => ({
            sub: "sub-nonce-check",
            email: "student@gmail.com",
            email_verified: true,
            nonce: "wrong-nonce",
          }),
        }),
    };

    await assert.rejects(
      () =>
        verifyGoogleIdTokenString({
          client: mockClientNonceMismatch as never,
          idToken: "fake.jwt.token",
          expectedAudience: "test-aud",
          expectedNonce: "expected-nonce",
        }),
      /security verification failed/i,
    );

    const mockClientUnverified = {
      verifyIdToken: () =>
        Promise.resolve({
          getPayload: () => ({
            sub: "sub-unverified",
            email: "student@gmail.com",
            email_verified: false,
            nonce: "expected-nonce",
          }),
        }),
    };

    await assert.rejects(
      () =>
        verifyGoogleIdTokenString({
          client: mockClientUnverified as never,
          idToken: "fake.jwt.token",
          expectedAudience: "test-aud",
          expectedNonce: "expected-nonce",
        }),
      /must be verified by Google/i,
    );

    const mockClientValid = {
      verifyIdToken: () =>
        Promise.resolve({
          getPayload: () => ({
            sub: "sub-valid",
            email: "  Student.Name@Gmail.com ",
            email_verified: true,
            nonce: "expected-nonce",
            name: "Aarav Verma",
            picture: "https://lh3.googleusercontent.com/a/avatar",
          }),
        }),
    };

    const verified = await verifyGoogleIdTokenString({
      client: mockClientValid as never,
      idToken: "fake.jwt.token",
      expectedAudience: "test-aud",
      expectedNonce: "expected-nonce",
    });
    assert.equal(verified.email, "student.name@gmail.com");
    assert.equal(verified.sub, "sub-valid");
    assert.equal(verified.fullName, "Aarav Verma");
  });

  void it("creates personal Gmail Google user without verified college and redirects to /onboarding", async () => {
    const gmailEmail = `personal.${RUN_ID}@gmail.com`;
    const gmailSub = `google-sub-gmail-${RUN_ID}`;

    const result = await authenticateWithGoogleProfile(
      {
        sub: gmailSub,
        email: gmailEmail,
        emailVerified: true,
        fullName: "Riya Personal",
        picture: "https://lh3.googleusercontent.com/a/riya",
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );
    createdUserIds.push(result.auth.user.id);

    assert.equal(result.isNewUser, true);
    assert.equal(result.auth.user.email, gmailEmail);
    assert.equal(result.auth.user.hasPassword, false);
    assert.equal(result.auth.user.googleLinked, true);
    assert.ok(result.auth.user.emailVerifiedAt);
    assert.equal(result.auth.profile?.fullName, "Riya Personal");
    assert.equal(result.auth.memberships.length, 0);
    assert.equal(result.hasCollegeMembership, false);
    assert.equal(result.hasVerifiedCollege, false);
    assert.equal(result.redirectPath, "/onboarding");

    // Session cookie works on /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `campusos_session=${result.sessionToken}` },
    });
    assert.equal(meRes.status, 200);

    // Selecting BPIT on /onboarding assigns BPIT with ACTIVE status & SELF_DECLARED source immediately
    const selectRes = await fetch(`${baseUrl}/api/colleges/select`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${result.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: bpitCollegeId }),
    });
    assert.equal(selectRes.status, 200);
    const selectJson = (await selectRes.json()) as {
      membership: {
        id: string;
        collegeId: string;
        status: string;
        source: string;
        verificationStatus: string;
      };
    };
    assert.equal(selectJson.membership.collegeId, bpitCollegeId);
    assert.equal(selectJson.membership.status, "ACTIVE");
    assert.equal(selectJson.membership.source, "SELF_DECLARED");
    assert.equal(selectJson.membership.verificationStatus, "PENDING");

    // Duplicate selection does NOT create a duplicate membership
    const dupSelectRes = await fetch(`${baseUrl}/api/colleges/select`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${result.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: bpitCollegeId }),
    });
    assert.equal(dupSelectRes.status, 200);
    const dupSelectJson = (await dupSelectRes.json()) as {
      membership: { id: string };
    };
    assert.equal(dupSelectJson.membership.id, selectJson.membership.id);

    // Immediate access to BPIT marketplace without waiting for verification
    const marketRes = await fetch(`${baseUrl}/api/assignment-requests`, {
      headers: {
        Cookie: `campusos_session=${result.sessionToken}`,
        "X-CampusOS-College-Id": bpitCollegeId,
      },
    });
    assert.equal(marketRes.status, 200);

    // Changing selected college replaces BPIT with another college cleanly
    const prisma = getPrismaClient();
    const dtu = await prisma.college.upsert({
      where: { slug: "dtu" },
      update: { isActive: true },
      create: {
        name: "Delhi Technological University",
        slug: "dtu",
        shortName: "DTU",
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
      },
    });

    const changeRes = await fetch(`${baseUrl}/api/colleges/change`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${result.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: dtu.id }),
    });
    assert.equal(changeRes.status, 200);
    const changeJson = (await changeRes.json()) as {
      membership: { collegeId: string; status: string; source: string };
    };
    assert.equal(changeJson.membership.collegeId, dtu.id);
    assert.equal(changeJson.membership.status, "ACTIVE");
    assert.equal(changeJson.membership.source, "SELF_DECLARED");

    const membershipsAfterChange = await prisma.collegeMembership.findMany({
      where: { userId: result.auth.user.id, status: "ACTIVE" },
    });
    assert.equal(membershipsAfterChange.length, 1);
    assert.equal(membershipsAfterChange[0]?.collegeId, dtu.id);

    // Switch back to BPIT and verify reporting + admin removal moderation
    await fetch(`${baseUrl}/api/colleges/change`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${result.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: bpitCollegeId }),
    });

    // Existing Google user logging in again logs into the same user & redirects to /
    const relogin = await authenticateWithGoogleProfile(
      {
        sub: gmailSub,
        email: gmailEmail,
        emailVerified: true,
        fullName: "Riya Personal",
        picture: "https://lh3.googleusercontent.com/a/riya",
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );
    assert.equal(relogin.isNewUser, false);
    assert.equal(relogin.auth.user.id, result.auth.user.id);
    assert.equal(relogin.redirectPath, "/");

    // Password login for Google-only user returns GOOGLE_AUTH_REQUIRED
    const pwLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
      },
      body: JSON.stringify({ email: gmailEmail, password: "SomePassword123" }),
    });
    assert.equal(pwLoginRes.status, 401);
    const pwLoginJson = (await pwLoginRes.json()) as { error: { code: string } };
    assert.equal(pwLoginJson.error.code, "GOOGLE_AUTH_REQUIRED");
  });

  void it("auto-assigns and verifies college membership for recognized college email domain", async () => {
    const collegeEmail = `campus.${RUN_ID}@${RECOGNIZED_DOMAIN}`;
    const collegeSub = `google-sub-college-${RUN_ID}`;

    const result = await authenticateWithGoogleProfile(
      {
        sub: collegeSub,
        email: collegeEmail,
        emailVerified: true,
        fullName: "Kabir Campus",
        picture: null,
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );
    createdUserIds.push(result.auth.user.id);

    assert.equal(result.isNewUser, true);
    assert.equal(result.hasCollegeMembership, true);
    assert.equal(result.hasVerifiedCollege, true);
    assert.equal(result.auth.memberships[0]?.collegeId, recognizedCollegeId);
    assert.equal(result.auth.memberships[0]?.status, "ACTIVE");
    assert.equal(result.auth.memberships[0]?.source, "EMAIL_DOMAIN");
    assert.equal(result.auth.memberships[0]?.verificationStatus, "VERIFIED");
    assert.equal(result.redirectPath, "/");
  });

  void it("supports reporting incorrect college membership and admin membership removal", async () => {
    const prisma = getPrismaClient();

    const reporter = await authenticateWithGoogleProfile(
      {
        sub: `google-sub-rep-${RUN_ID}`,
        email: `reporter.${RUN_ID}@${RECOGNIZED_DOMAIN}`,
        emailVerified: true,
        fullName: "Reporter Student",
        picture: null,
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );
    createdUserIds.push(reporter.auth.user.id);

    const suspect = await authenticateWithGoogleProfile(
      {
        sub: `google-sub-susp-${RUN_ID}`,
        email: `suspect.${RUN_ID}@gmail.com`,
        emailVerified: true,
        fullName: "Suspect Student",
        picture: null,
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );
    createdUserIds.push(suspect.auth.user.id);

    // Suspect selects recognizedCollegeId (ACTIVE, SELF_DECLARED)
    const selectRes = await fetch(`${baseUrl}/api/colleges/select`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${suspect.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: recognizedCollegeId }),
    });
    assert.equal(selectRes.status, 200);
    const selectJson = (await selectRes.json()) as { membership: { id: string } };

    // Reporter reports suspect's college membership
    const reportRes = await fetch(`${baseUrl}/api/colleges/memberships/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${reporter.sessionToken}`,
      },
      body: JSON.stringify({
        reportedUserId: suspect.auth.user.id,
        collegeId: recognizedCollegeId,
        reason: "Student does not attend this campus.",
      }),
    });
    assert.equal(reportRes.status, 201);

    // Duplicate open report is prevented
    const dupReportRes = await fetch(`${baseUrl}/api/colleges/memberships/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${reporter.sessionToken}`,
      },
      body: JSON.stringify({
        reportedUserId: suspect.auth.user.id,
        collegeId: recognizedCollegeId,
        reason: "Duplicate report attempt.",
      }),
    });
    assert.equal(dupReportRes.status, 409);

    // Promote reporter to COLLEGE_ADMIN to test moderation controls
    await prisma.collegeMembership.update({
      where: {
        userId_collegeId: {
          userId: reporter.auth.user.id,
          collegeId: recognizedCollegeId,
        },
      },
      data: { role: CollegeRole.COLLEGE_ADMIN },
    });

    const reportsListRes = await fetch(
      `${baseUrl}/api/admin/colleges/${recognizedCollegeId}/membership-reports`,
      { headers: { Cookie: `campusos_session=${reporter.sessionToken}` } },
    );
    assert.equal(reportsListRes.status, 200);
    const reportsJson = (await reportsListRes.json()) as {
      reports: Array<{ id: string; status: string }>;
    };
    assert.equal(reportsJson.reports.length, 1);

    // Admin removes the abusive/incorrect membership
    const delRes = await fetch(
      `${baseUrl}/api/admin/colleges/${recognizedCollegeId}/memberships/${selectJson.membership.id}`,
      {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "X-CampusOS-Request": "1",
          Cookie: `campusos_session=${reporter.sessionToken}`,
        },
        body: JSON.stringify({ reason: "Confirmed incorrect campus selection" }),
      },
    );
    assert.equal(delRes.status, 200);

    // Suspect loses marketplace access for that college immediately & cannot self-rejoin
    const blockedMarketRes = await fetch(`${baseUrl}/api/assignment-requests`, {
      headers: {
        Cookie: `campusos_session=${suspect.sessionToken}`,
        "X-CampusOS-College-Id": recognizedCollegeId,
      },
    });
    assert.equal(blockedMarketRes.status, 403);

    const rejoinRes = await fetch(`${baseUrl}/api/colleges/select`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
        Cookie: `campusos_session=${suspect.sessionToken}`,
      },
      body: JSON.stringify({ collegeId: recognizedCollegeId }),
    });
    assert.equal(rejoinRes.status, 403);
  });

  void it("links existing email/password account safely without duplicate users and rejects conflicting Google sub", async () => {
    const prisma = getPrismaClient();
    const existingEmail = `existing.pw.${RUN_ID}@example.com`;
    const passwordHash = await hashPassword("ExistingPass123");

    const existingUser = await prisma.user.create({
      data: {
        email: existingEmail,
        passwordHash,
        emailVerifiedAt: new Date(),
        accountStatus: AccountStatus.ACTIVE,
        platformRole: PlatformRole.USER,
        profile: {
          create: {
            fullName: "Existing Student",
            username: `existing_${RUN_ID}`,
          },
        },
        memberships: {
          create: {
            collegeId: bpitCollegeId,
            role: CollegeRole.STUDENT,
            verificationStatus: CollegeVerificationStatus.PENDING,
          },
        },
      },
    });
    createdUserIds.push(existingUser.id);

    // First Google login with matching email links googleSub safely
    const linked = await authenticateWithGoogleProfile(
      {
        sub: `google-sub-linked-${RUN_ID}`,
        email: existingEmail,
        emailVerified: true,
        fullName: "Google Display Name",
        picture: "https://lh3.googleusercontent.com/a/existing",
      },
      { userAgent: "node-test", ipAddress: "127.0.0.1" },
    );

    assert.equal(linked.isNewUser, false);
    assert.equal(linked.auth.user.id, existingUser.id);
    assert.equal(linked.auth.user.hasPassword, true);
    assert.equal(linked.auth.user.googleLinked, true);
    // Preserves existing profile fullName and pending membership status (non-recognized domain)
    assert.equal(linked.auth.profile?.fullName, "Existing Student");
    assert.equal(linked.auth.memberships[0]?.verificationStatus, "PENDING");
    assert.equal(linked.redirectPath, "/");

    // Existing email/password login STILL works after Google linking
    const pwRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CampusOS-Request": "1",
      },
      body: JSON.stringify({ email: existingEmail, password: "ExistingPass123" }),
    });
    assert.equal(pwRes.status, 200);

    // Different Google sub attempting to sign in with already-linked email is rejected
    await assert.rejects(
      () =>
        authenticateWithGoogleProfile(
          {
            sub: `different-google-sub-${RUN_ID}`,
            email: existingEmail,
            emailVerified: true,
            fullName: "Attacker",
            picture: null,
          },
          { userAgent: "node-test", ipAddress: "127.0.0.1" },
        ),
      /already linked to a different Google account/i,
    );
  });
});
