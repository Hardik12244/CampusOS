import type { NextFunction, Request, Response } from "express";
import {
  AccountStatus,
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

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      lastActiveAt: true,
      user: {
        select: {
          id: true,
          email: true,
          passwordHash: true,
          googleSub: true,
          emailVerifiedAt: true,
          accountStatus: true,
          platformRole: true,
          createdAt: true,
          profile: true,
          memberships: {
            where: { status: CollegeMembershipStatus.ACTIVE },
            include: { college: true },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= now ||
    session.user.accountStatus !== AccountStatus.ACTIVE ||
    !session.user.emailVerifiedAt
  ) {
    return undefined;
  }

  if (now.getTime() - session.lastActiveAt.getTime() > LAST_ACTIVE_THROTTLE_MS) {
    void prisma.session
      .update({
        where: { id: session.id },
        data: { lastActiveAt: now },
      })
      .catch(() => undefined);
  }

  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      email: session.user.email,
      emailVerifiedAt: session.user.emailVerifiedAt,
      accountStatus: session.user.accountStatus,
      platformRole: session.user.platformRole,
      hasPassword: Boolean(session.user.passwordHash),
      googleLinked: Boolean(session.user.googleSub),
      createdAt: session.user.createdAt,
    },
    profile: session.user.profile,
    memberships: session.user.memberships,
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

export function hasCollegeAccess(auth: AuthContext, collegeId: string): boolean {
  return auth.memberships.some((membership) => membership.collegeId === collegeId);
}
