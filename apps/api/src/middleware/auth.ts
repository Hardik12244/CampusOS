import type { NextFunction, Request, Response } from "express";
import {
  AccountStatus,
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
    createdAt: Date;
  };
  profile: Profile | null;
  memberships: AuthMembership[];
}

export type AuthenticatedRequest = Request & { auth: AuthContext };

const LAST_ACTIVE_THROTTLE_MS = 5 * 60 * 1000;

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawToken = cookies?.[env.sessionCookieName];

  if (typeof rawToken !== "string" || rawToken.length === 0) {
    req.auth = undefined;
    next();
    return;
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
          emailVerifiedAt: true,
          accountStatus: true,
          platformRole: true,
          createdAt: true,
          profile: true,
          memberships: {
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
    session.user.accountStatus !== AccountStatus.ACTIVE
  ) {
    req.auth = undefined;
    next();
    return;
  }

  if (now.getTime() - session.lastActiveAt.getTime() > LAST_ACTIVE_THROTTLE_MS) {
    void prisma.session
      .update({
        where: { id: session.id },
        data: { lastActiveAt: now },
      })
      .catch(() => undefined);
  }

  req.auth = {
    sessionId: session.id,
    user: {
      id: session.user.id,
      email: session.user.email,
      emailVerifiedAt: session.user.emailVerifiedAt,
      accountStatus: session.user.accountStatus,
      platformRole: session.user.platformRole,
      createdAt: session.user.createdAt,
    },
    profile: session.user.profile,
    memberships: session.user.memberships,
  };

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

export function requireVerifiedCollege(collegeIdParam?: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
    }

    const targetCollegeId = collegeIdParam ? req.params[collegeIdParam] : undefined;
    const hasVerifiedMembership = req.auth.memberships.some((membership) => {
      if (membership.verificationStatus !== CollegeVerificationStatus.VERIFIED) {
        return false;
      }
      return targetCollegeId ? membership.collegeId === targetCollegeId : true;
    });

    if (!hasVerifiedMembership) {
      throw new AppError(
        403,
        "COLLEGE_NOT_VERIFIED",
        "A verified college membership is required for this action",
      );
    }

    next();
  };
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
