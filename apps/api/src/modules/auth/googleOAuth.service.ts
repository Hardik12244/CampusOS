import crypto from "node:crypto";
import {
  AccountStatus,
  CollegeMembershipSource,
  CollegeMembershipStatus,
  CollegeRole,
  CollegeVerificationStatus,
  PlatformRole,
  getPrismaClient,
} from "@campus-os/database";
import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import { generateOpaqueToken, hashToken, timingSafeHexEqual } from "../../utils/crypto.js";
import { logger } from "../../utils/logger.js";
import { provisionDefaultLaunchPlansForUser } from "../monetisation/monetisation.service.js";
import {
  deriveDefaultDisplayName,
  generateUniqueUsername,
  getSessionExpiry,
  isPrismaUniqueConstraintError,
  sanitizeAuthPayload,
  type SanitizedAuthPayload,
  type SessionMeta,
} from "./auth.service.js";

export const OAUTH_STATE_COOKIE_NAME = "campusos_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";

const EPHEMERAL_FALLBACK_STATE_KEY = crypto.randomBytes(32);

export type OAuthAuthMode = "login" | "signup";

export interface OAuthStatePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  mode: OAuthAuthMode;
  nextPath: string | null;
  exp: number;
}

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  fullName: string | null;
  picture: string | null;
}

export interface GoogleAuthResult {
  auth: SanitizedAuthPayload;
  sessionToken: string;
  sessionExpiresAt: Date;
  redirectPath: string;
  isNewUser: boolean;
  hasCollegeMembership: boolean;
  hasVerifiedCollege: boolean;
}

function getOAuthStateSigningKey(): Buffer {
  if (env.google.stateSecret) {
    return crypto.createHash("sha256").update(env.google.stateSecret).digest();
  }
  if (env.google.clientSecret) {
    return crypto
      .createHash("sha256")
      .update(`campusos-oauth-state:${env.google.clientSecret}`)
      .digest();
  }
  return EPHEMERAL_FALLBACK_STATE_KEY;
}

export function sanitizeRedirectPath(rawPath?: string | null): string | null {
  if (!rawPath) {
    return null;
  }
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  return trimmed;
}

export function normalizeOAuthMode(rawMode?: string | null): OAuthAuthMode {
  return rawMode === "signup" ? "signup" : "login";
}

function sanitizeGooglePictureUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 500) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function signStatePayload(payload: OAuthStatePayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getOAuthStateSigningKey())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function parseAndVerifyOAuthStateCookie(
  cookieValue: unknown,
  queryState: unknown,
): OAuthStatePayload {
  if (typeof cookieValue !== "string" || !cookieValue.includes(".")) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Your Google sign-in session expired. Please try again.",
    );
  }

  const [encodedPayload, signature] = cookieValue.split(".");
  if (!encodedPayload || !signature) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Your Google sign-in session could not be verified. Please try again.",
    );
  }

  const expectedSignature = crypto
    .createHmac("sha256", getOAuthStateSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Your Google sign-in session could not be verified. Please try again.",
    );
  }

  let parsed: OAuthStatePayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as OAuthStatePayload;
  } catch {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Your Google sign-in session could not be verified. Please try again.",
    );
  }

  if (
    !parsed ||
    typeof parsed.state !== "string" ||
    typeof parsed.nonce !== "string" ||
    typeof parsed.codeVerifier !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= Date.now()
  ) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Your Google sign-in session expired. Please try again.",
    );
  }

  if (typeof queryState !== "string" || !timingSafeHexEqual(parsed.state, queryState)) {
    throw new AppError(
      400,
      "INVALID_OAUTH_STATE",
      "Google sign-in state mismatch. Please try again.",
    );
  }

  return parsed;
}

export function peekOAuthStateContext(cookieValue: unknown): {
  mode: OAuthAuthMode;
  nextPath: string | null;
} {
  if (typeof cookieValue !== "string" || !cookieValue.includes(".")) {
    return { mode: "login", nextPath: null };
  }

  try {
    const [encodedPayload, signature] = cookieValue.split(".");
    if (!encodedPayload || !signature) {
      return { mode: "login", nextPath: null };
    }
    const expectedSignature = crypto
      .createHmac("sha256", getOAuthStateSigningKey())
      .update(encodedPayload)
      .digest("base64url");
    const sigBuf = Buffer.from(signature, "utf8");
    const expectedBuf = Buffer.from(expectedSignature, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { mode: "login", nextPath: null };
    }
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<OAuthStatePayload>;
    return {
      mode: normalizeOAuthMode(parsed.mode),
      nextPath: sanitizeRedirectPath(parsed.nextPath),
    };
  } catch {
    return { mode: "login", nextPath: null };
  }
}

export function createGoogleAuthorizationFlow(params: {
  mode?: OAuthAuthMode;
  nextPath?: string | null;
}): {
  authorizationUrl: string;
  stateCookieValue: string;
  expiresAt: Date;
} {
  if (!env.google.enabled || !env.google.clientId || !env.google.clientSecret) {
    throw new AppError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google authentication is not configured on the server yet.",
    );
  }

  const state = generateOpaqueToken(24);
  const nonce = generateOpaqueToken(24);
  const codeVerifier = generateOpaqueToken(32);
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);

  const statePayload: OAuthStatePayload = {
    state,
    nonce,
    codeVerifier,
    mode: params.mode ?? "login",
    nextPath: sanitizeRedirectPath(params.nextPath),
    exp: expiresAt.getTime(),
  };

  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", env.google.clientId);
  url.searchParams.set("redirect_uri", env.google.callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");

  return {
    authorizationUrl: url.toString(),
    stateCookieValue: signStatePayload(statePayload),
    expiresAt,
  };
}

export async function exchangeGoogleCodeAndVerifyIdToken(params: {
  code: string;
  codeVerifier: string;
  expectedNonce: string;
}): Promise<VerifiedGoogleProfile> {
  if (!env.google.enabled || !env.google.clientId || !env.google.clientSecret) {
    throw new AppError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google authentication is not configured on the server yet.",
    );
  }

  const client = new OAuth2Client(
    env.google.clientId,
    env.google.clientSecret,
    env.google.callbackUrl,
  );

  let idToken: string | undefined;
  try {
    const tokenResponse = await client.getToken({
      code: params.code,
      codeVerifier: params.codeVerifier,
      redirect_uri: env.google.callbackUrl,
    });
    idToken = tokenResponse.tokens.id_token ?? undefined;
  } catch (error) {
    logger.warn("Google OAuth token exchange failed", {
      message: error instanceof Error ? error.message : "Unknown token exchange error",
    });
    throw new AppError(
      401,
      "GOOGLE_TOKEN_EXCHANGE_FAILED",
      "Could not complete Google sign-in. Please try again.",
    );
  }

  if (!idToken) {
    throw new AppError(
      401,
      "INVALID_GOOGLE_TOKEN",
      "Google did not return a valid identity token. Please try again.",
    );
  }

  return verifyGoogleIdTokenString({
    client,
    idToken,
    expectedAudience: env.google.clientId,
    expectedNonce: params.expectedNonce,
  });
}

export async function verifyGoogleIdTokenString(params: {
  client?: OAuth2Client;
  idToken: string;
  expectedAudience: string;
  expectedNonce: string;
}): Promise<VerifiedGoogleProfile> {
  const client = params.client ?? new OAuth2Client(params.expectedAudience);

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: params.idToken,
      audience: params.expectedAudience,
    });
    payload = ticket.getPayload();
  } catch (error) {
    logger.warn("Google ID token verification failed", {
      message: error instanceof Error ? error.message : "Unknown verification error",
    });
    throw new AppError(
      401,
      "INVALID_GOOGLE_TOKEN",
      "Google identity verification failed or expired. Please try again.",
    );
  }

  if (!payload || !payload.sub || !payload.email) {
    throw new AppError(
      401,
      "INVALID_GOOGLE_TOKEN",
      "Google did not provide required account details. Please try again.",
    );
  }

  if (
    typeof payload.nonce !== "string" ||
    !timingSafeHexEqual(payload.nonce, params.expectedNonce)
  ) {
    throw new AppError(
      401,
      "INVALID_GOOGLE_NONCE",
      "Google sign-in security verification failed. Please try again.",
    );
  }

  if (payload.email_verified !== true) {
    throw new AppError(
      403,
      "GOOGLE_EMAIL_UNVERIFIED",
      "Your Google email address must be verified by Google before signing in.",
    );
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    fullName: payload.name?.trim() || null,
    picture: sanitizeGooglePictureUrl(payload.picture),
  };
}

export function determineGooglePostAuthRedirect(params: {
  emailVerifiedAt: Date | null;
  membershipsCount: number;
  nextPath: string | null;
}): string {
  if (!params.emailVerifiedAt) {
    return "/verify-email";
  }

  if (params.membershipsCount === 0) {
    if (params.nextPath) {
      return `/onboarding?next=${encodeURIComponent(params.nextPath)}`;
    }
    return "/onboarding";
  }

  return params.nextPath ?? "/";
}

export async function authenticateWithGoogleProfile(
  googleProfile: VerifiedGoogleProfile,
  meta: SessionMeta,
  nextPath: string | null = null,
): Promise<GoogleAuthResult> {
  if (!googleProfile.emailVerified) {
    throw new AppError(
      403,
      "GOOGLE_EMAIL_UNVERIFIED",
      "Your Google email address must be verified before signing in.",
    );
  }

  const prisma = getPrismaClient();
  const normalizedEmail = googleProfile.email.trim().toLowerCase();
  const emailDomain = normalizedEmail.split("@")[1]?.toLowerCase() ?? "";
  const now = new Date();

  const matchingDomains = emailDomain
    ? await prisma.collegeEmailDomain.findMany({
        where: {
          domain: emailDomain,
          isActive: true,
          college: { isActive: true },
        },
        include: { college: true },
        take: 2,
      })
    : [];

  // Only recognize a college automatically if its verified email domain is uniquely mapped.
  const uniquelyMappedCollege = matchingDomains.length === 1 ? matchingDomains[0]!.college : null;

  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashToken(rawSessionToken);
  const sessionExpiresAt = getSessionExpiry();
  const candidateUsername = await generateUniqueUsername(normalizedEmail);

  try {
    const result = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({
        where: { googleSub: googleProfile.sub },
        include: {
          profile: true,
          memberships: {
            where: { status: CollegeMembershipStatus.ACTIVE },
            include: { college: true },
            orderBy: { createdAt: "asc" },
          },
        },
      });

      let isNewUser = false;

      if (user) {
        if (user.accountStatus !== AccountStatus.ACTIVE) {
          throw new AppError(
            403,
            "ACCOUNT_INACTIVE",
            "This account is currently suspended or inactive",
          );
        }

        if (!user.emailVerifiedAt) {
          user = await tx.user.update({
            where: { id: user.id },
            data: { emailVerifiedAt: now },
            include: {
              profile: true,
              memberships: {
                where: { status: CollegeMembershipStatus.ACTIVE },
                include: { college: true },
                orderBy: { createdAt: "asc" },
              },
            },
          });
        }

        if (user.profile && !user.profile.profileImageUrl && googleProfile.picture) {
          await tx.profile.update({
            where: { id: user.profile.id },
            data: { profileImageUrl: googleProfile.picture },
          });
        }
      } else {
        const existingByEmail = await tx.user.findUnique({
          where: { email: normalizedEmail },
          include: {
            profile: true,
            memberships: {
              include: { college: true },
              orderBy: { createdAt: "asc" },
            },
          },
        });

        if (existingByEmail) {
          if (existingByEmail.accountStatus !== AccountStatus.ACTIVE) {
            throw new AppError(
              403,
              "ACCOUNT_INACTIVE",
              "This account is currently suspended or inactive",
            );
          }

          if (existingByEmail.googleSub && existingByEmail.googleSub !== googleProfile.sub) {
            throw new AppError(
              409,
              "GOOGLE_ACCOUNT_CONFLICT",
              "An account with this email is already linked to a different Google account.",
            );
          }

          user = await tx.user.update({
            where: { id: existingByEmail.id },
            data: {
              googleSub: googleProfile.sub,
              googleLinkedAt: existingByEmail.googleLinkedAt ?? now,
              emailVerifiedAt: existingByEmail.emailVerifiedAt ?? now,
            },
            include: {
              profile: true,
              memberships: {
                where: { status: CollegeMembershipStatus.ACTIVE },
                include: { college: true },
                orderBy: { createdAt: "asc" },
              },
            },
          });

          // If the user previously had an unverified email/password signup and just verified via Google,
          // upgrade ONLY if their verified domain is uniquely mapped in CollegeEmailDomain.
          if (uniquelyMappedCollege) {
            const existingCollegeMembership = user.memberships.find(
              (m) => m.collegeId === uniquelyMappedCollege.id,
            );
            if (!existingCollegeMembership) {
              await tx.collegeMembership.create({
                data: {
                  userId: user.id,
                  collegeId: uniquelyMappedCollege.id,
                  role: CollegeRole.STUDENT,
                  verificationStatus: CollegeVerificationStatus.VERIFIED,
                  verifiedAt: now,
                },
              });
            } else if (
              existingCollegeMembership.verificationStatus === CollegeVerificationStatus.PENDING
            ) {
              await tx.collegeMembership.update({
                where: { id: existingCollegeMembership.id },
                data: {
                  verificationStatus: CollegeVerificationStatus.VERIFIED,
                  verifiedAt: now,
                },
              });
            }
          }

          if (user.profile && !user.profile.profileImageUrl && googleProfile.picture) {
            await tx.profile.update({
              where: { id: user.profile.id },
              data: { profileImageUrl: googleProfile.picture },
            });
          } else if (!user.profile) {
            await tx.profile.create({
              data: {
                userId: user.id,
                fullName:
                  googleProfile.fullName?.slice(0, 80) || deriveDefaultDisplayName(normalizedEmail),
                username: candidateUsername,
                profileImageUrl: googleProfile.picture,
              },
            });
          }
        } else {
          isNewUser = true;
          const displayName =
            googleProfile.fullName?.slice(0, 80) || deriveDefaultDisplayName(normalizedEmail);

          user = await tx.user.create({
            data: {
              email: normalizedEmail,
              passwordHash: null,
              googleSub: googleProfile.sub,
              googleLinkedAt: now,
              emailVerifiedAt: now,
              accountStatus: AccountStatus.ACTIVE,
              platformRole: PlatformRole.USER,
              profile: {
                create: {
                  fullName: displayName,
                  username: candidateUsername,
                  profileImageUrl: googleProfile.picture,
                },
              },
              ...(uniquelyMappedCollege
                ? {
                    memberships: {
                      create: {
                        collegeId: uniquelyMappedCollege.id,
                        role: CollegeMembershipStatus.ACTIVE
                          ? CollegeRole.STUDENT
                          : CollegeRole.STUDENT,
                        status: CollegeMembershipStatus.ACTIVE,
                        source: CollegeMembershipSource.EMAIL_DOMAIN,
                        verificationStatus: CollegeVerificationStatus.VERIFIED,
                        verifiedAt: now,
                      },
                    },
                  }
                : {}),
            },
            include: {
              profile: true,
              memberships: {
                where: { status: CollegeMembershipStatus.ACTIVE },
                include: { college: true },
                orderBy: { createdAt: "asc" },
              },
            },
          });

          await provisionDefaultLaunchPlansForUser(tx, user.id);
        }
      }

      const refreshedUser = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        include: {
          profile: true,
          memberships: {
            where: { status: CollegeMembershipStatus.ACTIVE },
            include: { college: true },
            orderBy: { createdAt: "asc" },
          },
        },
      });

      await tx.session.create({
        data: {
          userId: refreshedUser.id,
          tokenHash: sessionTokenHash,
          expiresAt: sessionExpiresAt,
          userAgent: meta.userAgent ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { refreshedUser, isNewUser };
    });

    const memberships = result.refreshedUser.memberships;
    const redirectPath = determineGooglePostAuthRedirect({
      emailVerifiedAt: result.refreshedUser.emailVerifiedAt,
      membershipsCount: memberships.length,
      nextPath: sanitizeRedirectPath(nextPath),
    });

    return {
      auth: sanitizeAuthPayload({
        user: {
          id: result.refreshedUser.id,
          email: result.refreshedUser.email,
          emailVerifiedAt: result.refreshedUser.emailVerifiedAt,
          accountStatus: result.refreshedUser.accountStatus,
          platformRole: result.refreshedUser.platformRole,
          restrictedUntil: result.refreshedUser.restrictedUntil,
          restrictionReason: result.refreshedUser.restrictionReason,
          hasPassword: Boolean(result.refreshedUser.passwordHash),
          googleLinked: Boolean(result.refreshedUser.googleSub),
          createdAt: result.refreshedUser.createdAt,
        },
        profile: result.refreshedUser.profile,
        memberships,
      }),
      sessionToken: rawSessionToken,
      sessionExpiresAt,
      redirectPath,
      isNewUser: result.isNewUser,
      hasCollegeMembership: memberships.length > 0,
      hasVerifiedCollege: memberships.some(
        (m) => m.verificationStatus === CollegeVerificationStatus.VERIFIED,
      ),
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isPrismaUniqueConstraintError(error)) {
      throw new AppError(
        409,
        "GOOGLE_ACCOUNT_ALREADY_LINKED",
        "This Google account or email is already linked to an existing CampusOS account.",
      );
    }
    throw error;
  }
}
