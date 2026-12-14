import type { NextFunction, Request, Response } from "express";
import {
  type AccountStatus,
  CollegeMembershipStatus,
  CollegeRole,
  CollegeVerificationStatus,
  PlatformRole,
  getPrismaClient,
  type College,
  type CollegeMembership,
  type Profile,
} from "@campus-os/database";
import { env } from "../config/env.js";
import { hashToken } from "../utils/crypto.js";
import { AppError } from "./errorHandler.js";

export interface AuthMembership extends CollegeMembership {
  college: College;
}

export interface AuthContext {
  sessionId: string;
  user: {
    id: string;
    email: string;
    emailVerifiedAt: Date | null;
    accountStatus: AccountStatus;
    platformRole: PlatformRole;
    restrictedUntil: Date | null;
    restrictionReason: string | null;
    hasPassword: boolean;
    googleLinked: boolean;
    createdAt: Date;
  };
  profile: Profile | null;
  memberships: AuthMembership[];
}

export type AuthenticatedRequest = Request & { auth: AuthContext };

const LAST_ACTIVE_THROTTLE_MS = 5 * 60 * 1000;

export async function resolveAuthenticatedSessionFromToken(
  rawToken: unknown,
): Promise<AuthContext | undefined> {
  if (typeof rawToken !== "string" || rawToken.length === 0) {
    return undefined;
  }

  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  interface RawAuthRow {
    sessionId: string;
    lastActiveAt: Date | string;
    userId: string;
    email: string;
    hasPassword: boolean;
    googleLinked: boolean;
    emailVerifiedAt: Date | string | null;
    accountStatus: AccountStatus;
    platformRole: PlatformRole;
    restrictedUntil: Date | string | null;
    restrictionReason: string | null;
    userCreatedAt: Date | string;
    profile:
      | (Omit<Profile, "createdAt" | "updatedAt" | "profileCompletedAt"> & {
          createdAt: Date | string;
          updatedAt: Date | string;
          profileCompletedAt: Date | string | null;
        })
      | null;
    memberships: Array<
      Omit<CollegeMembership, "createdAt" | "updatedAt" | "verifiedAt" | "removedAt"> & {
        createdAt: Date | string;
        updatedAt: Date | string;
        verifiedAt: Date | string | null;
        removedAt: Date | string | null;
        college: Omit<College, "createdAt" | "updatedAt"> & {
          createdAt: Date | string;
          updatedAt: Date | string;
        };
      }
    >;
  }

  const rows = await prisma.$queryRaw<RawAuthRow[]>`
    SELECT
      s."id" AS "sessionId",
      s."lastActiveAt" AS "lastActiveAt",
      u."id" AS "userId",
      u."email" AS "email",
      (u."passwordHash" IS NOT NULL) AS "hasPassword",
      (u."googleSub" IS NOT NULL) AS "googleLinked",
      u."emailVerifiedAt" AS "emailVerifiedAt",
      u."accountStatus"::text AS "accountStatus",
      u."platformRole"::text AS "platformRole",
      u."restrictedUntil" AS "restrictedUntil",
      u."restrictionReason" AS "restrictionReason",
      u."createdAt" AS "userCreatedAt",
      to_jsonb(p.*) AS "profile",
      COALESCE(m."memberships", '[]'::json) AS "memberships"
    FROM "sessions" s
    INNER JOIN "users" u ON u."id" = s."userId"
    LEFT JOIN "profiles" p ON p."userId" = u."id"
    LEFT JOIN LATERAL (
      SELECT json_agg(
        to_jsonb(cm.*) || jsonb_build_object('college', to_jsonb(c.*))
        ORDER BY cm."createdAt" ASC
      ) AS "memberships"
      FROM "college_memberships" cm
      INNER JOIN "colleges" c ON c."id" = cm."collegeId"
      WHERE cm."userId" = u."id"
        AND cm."status" = 'ACTIVE'::"CollegeMembershipStatus"
    ) m ON TRUE
    WHERE s."tokenHash" = ${tokenHash}
      AND s."revokedAt" IS NULL
      AND s."expiresAt" > ${now}
      AND u."accountStatus" = 'ACTIVE'::"AccountStatus"
      AND u."emailVerifiedAt" IS NOT NULL
    LIMIT 1
  `;

  const row = rows[0];
  if (!row) {
    return undefined;
  }

  const lastActiveAt =
    row.lastActiveAt instanceof Date ? row.lastActiveAt : new Date(row.lastActiveAt);

  if (now.getTime() - lastActiveAt.getTime() > LAST_ACTIVE_THROTTLE_MS) {
    void prisma.session
      .update({
        where: { id: row.sessionId },
        data: { lastActiveAt: now },
      })
      .catch(() => undefined);
  }

  const profile: Profile | null = row.profile
    ? {
        ...row.profile,
        skills: Array.isArray(row.profile.skills) ? row.profile.skills : [],
        interests: Array.isArray(row.profile.interests) ? row.profile.interests : [],
        profileCompletedAt: row.profile.profileCompletedAt
          ? new Date(row.profile.profileCompletedAt)
          : null,
        createdAt: new Date(row.profile.createdAt),
        updatedAt: new Date(row.profile.updatedAt),
      }
    : null;

  const memberships: AuthMembership[] = (row.memberships ?? []).map((m) => ({
    ...m,
    verifiedAt: m.verifiedAt ? new Date(m.verifiedAt) : null,
    removedAt: m.removedAt ? new Date(m.removedAt) : null,
    createdAt: new Date(m.createdAt),
    updatedAt: new Date(m.updatedAt),
    college: {
      ...m.college,
      createdAt: new Date(m.college.createdAt),
      updatedAt: new Date(m.college.updatedAt),
    },
  }));

  return {
    sessionId: row.sessionId,
    user: {
      id: row.userId,
      email: row.email,
      emailVerifiedAt: row.emailVerifiedAt ? new Date(row.emailVerifiedAt) : null,
      accountStatus: row.accountStatus,
      platformRole: row.platformRole,
      restrictedUntil: row.restrictedUntil ? new Date(row.restrictedUntil) : null,
      restrictionReason: row.restrictionReason ?? null,
      hasPassword: Boolean(row.hasPassword),
      googleLinked: Boolean(row.googleLinked),
      createdAt: new Date(row.userCreatedAt),
    },
    profile,
    memberships,
  };
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawToken = cookies?.[env.sessionCookieName];
  req.auth = await resolveAuthenticatedSessionFromToken(rawToken);
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  next();
}

export function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  if (!req.auth.user.emailVerifiedAt) {
    throw new AppError(403, "EMAIL_NOT_VERIFIED", "Please verify your email address first");
  }
  next();
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  if (req.auth.user.platformRole !== PlatformRole.PLATFORM_ADMIN) {
    throw new AppError(403, "FORBIDDEN", "Platform administrator permissions are required");
  }
  next();
}

export function requireCollegeAdmin(collegeIdParam = "collegeId") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }

    if (req.auth.user.platformRole === PlatformRole.PLATFORM_ADMIN) {
      next();
      return;
    }

    const targetCollegeId = req.params[collegeIdParam];
    if (typeof targetCollegeId !== "string" || !targetCollegeId) {
      throw new AppError(400, "INVALID_COLLEGE_ID", "College identifier is required");
    }

    const isCollegeAdmin = req.auth.memberships.some(
      (membership) =>
        membership.collegeId === targetCollegeId &&
        membership.status === CollegeMembershipStatus.ACTIVE &&
        membership.role === CollegeRole.COLLEGE_ADMIN &&
        membership.verificationStatus === CollegeVerificationStatus.VERIFIED,
    );

    if (!isCollegeAdmin) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "College administrator permissions for this college are required",
      );
    }

    next();
  };
}

export function resolveActiveCollege(req: Request): AuthMembership {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  if (req.auth.memberships.length === 0) {
    throw new AppError(
      403,
      "NO_COLLEGE_MEMBERSHIP",
      "A campus membership is required for this action",
    );
  }

  const requestedCollegeId = req.get("x-campusos-college-id")?.trim();
  if (requestedCollegeId) {
    const matched = req.auth.memberships.find(
      (membership) => membership.collegeId === requestedCollegeId,
    );
    if (!matched) {
      throw new AppError(403, "COLLEGE_ACCESS_DENIED", "You do not belong to the selected college");
    }
    return matched;
  }

  return req.auth.memberships[0]!;
}

export function assertNotRestricted(auth: AuthContext, actionLabel = "perform this action"): void {
  if (auth.user.restrictedUntil && auth.user.restrictedUntil.getTime() > Date.now()) {
    const untilIso = auth.user.restrictedUntil.toISOString().slice(0, 10);
    const reasonSuffix = auth.user.restrictionReason ? ` (${auth.user.restrictionReason})` : "";
    throw new AppError(
      403,
      "ACCOUNT_RESTRICTED",
      `Your account is temporarily restricted until ${untilIso} and cannot ${actionLabel}${reasonSuffix}. You can still view existing jobs and respond to open disputes.`,
    );
  }
}

export function hasCollegeAccess(auth: AuthContext, collegeId: string): boolean {
  return auth.memberships.some((membership) => membership.collegeId === collegeId);
}
