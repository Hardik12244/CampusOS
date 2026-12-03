import crypto from "node:crypto";
import {
  AccountStatus,
  CollegeRole,
  CollegeVerificationStatus,
  PlatformRole,
  Prisma,
  getPrismaClient,
  type College,
  type CollegeMembership,
  type Profile,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { AuthContext } from "../../middleware/auth.js";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../../utils/crypto.js";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../../services/email/email.service.js";
import type { EmailDeliveryResult } from "../../services/email/email.types.js";
import { RESERVED_USERNAMES } from "./auth.schemas.js";

// Precomputed dummy Argon2id hash used to equalize login timing when account does not exist.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export interface SanitizedMembership {
  id: string;
  collegeId: string;
  role: CollegeRole;
  verificationStatus: CollegeVerificationStatus;
  verifiedAt: Date | null;
  createdAt: Date;
  college: {
    id: string;
    name: string;
    slug: string;
    shortName: string | null;
    university: string | null;
    city: string | null;
    state: string | null;
    logoUrl: string | null;
  };
}

export interface SanitizedAuthPayload {
  user: {
    id: string;
    email: string;
    emailVerifiedAt: Date | null;
    accountStatus: AccountStatus;
    platformRole: PlatformRole;
    createdAt: Date;
  };
  profile: {
    id: string;
    fullName: string;
    username: string;
    profileImageUrl: string | null;
    bio: string | null;
    course: string | null;
    branch: string | null;
    graduationYear: number | null;
    skills: string[];
    interests: string[];
    profileCompletedAt: Date | null;
  } | null;
  memberships: SanitizedMembership[];
}

export function sanitizeAuthPayload(input: {
  user: AuthContext["user"];
  profile: Profile | null;
  memberships: (CollegeMembership & { college: College })[];
}): SanitizedAuthPayload {
  return {
    user: {
      id: input.user.id,
      email: input.user.email,
      emailVerifiedAt: input.user.emailVerifiedAt,
      accountStatus: input.user.accountStatus,
      platformRole: input.user.platformRole,
      createdAt: input.user.createdAt,
    },
    profile: input.profile
      ? {
          id: input.profile.id,
          fullName: input.profile.fullName,
          username: input.profile.username,
          profileImageUrl: input.profile.profileImageUrl,
          bio: input.profile.bio,
          course: input.profile.course,
          branch: input.profile.branch,
          graduationYear: input.profile.graduationYear,
          skills: input.profile.skills,
          interests: input.profile.interests,
          profileCompletedAt: input.profile.profileCompletedAt,
        }
      : null,
    memberships: input.memberships.map((membership) => ({
      id: membership.id,
      collegeId: membership.collegeId,
      role: membership.role,
      verificationStatus: membership.verificationStatus,
      verifiedAt: membership.verifiedAt,
      createdAt: membership.createdAt,
      college: {
        id: membership.college.id,
        name: membership.college.name,
        slug: membership.college.slug,
        shortName: membership.college.shortName,
        university: membership.college.university,
        city: membership.college.city,
        state: membership.college.state,
        logoUrl: membership.college.logoUrl,
      },
    })),
  };
}

function getSessionExpiry(): Date {
  return new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);
}

function getVerificationExpiry(): Date {
  return new Date(Date.now() + env.emailVerificationTtlHours * 60 * 60 * 1000);
}

function getPasswordResetExpiry(): Date {
  return new Date(Date.now() + env.passwordResetTtlMinutes * 60 * 1000);
}

function buildBaseUsername(fullName: string, email: string): string {
  const rawBase = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);

  const fallback = email
    .split("@")[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);

  let candidate = rawBase.length >= 3 ? rawBase : (fallback ?? "student");
  if (candidate.length < 3) {
    candidate = `student_${candidate}`;
  }
  if (!/^[a-z0-9]/.test(candidate)) {
    candidate = `u_${candidate}`;
  }
  if (RESERVED_USERNAMES.has(candidate)) {
    candidate = `${candidate}_user`;
  }
  return candidate.slice(0, 24);
}

async function generateUniqueUsername(fullName: string, email: string): Promise<string> {
  const prisma = getPrismaClient();
  const base = buildBaseUsername(fullName, email);

  const existingBase = await prisma.profile.findUnique({
    where: { username: base },
    select: { id: true },
  });
  if (!existingBase) {
    return base;
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = crypto.randomInt(1000, 9999);
    const candidate = `${base.slice(0, 24)}_${suffix}`;
    const exists = await prisma.profile.findUnique({
      where: { username: candidate },
      select: { id: true },
    });
    if (!exists) {
      return candidate;
    }
  }

  return `student_${crypto.randomBytes(4).toString("hex")}`;
}

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

export async function registerStudent(
  input: {
    fullName: string;
    email: string;
    password: string;
    collegeId: string;
    username?: string;
  },
  meta: SessionMeta,
): Promise<{
  auth: SanitizedAuthPayload;
  sessionToken: string;
  sessionExpiresAt: Date;
  emailDelivery: EmailDeliveryResult;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = input.email.trim().toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existingUser) {
    throw new AppError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists");
  }

  const college = await prisma.college.findFirst({
    where: { id: input.collegeId, isActive: true },
  });
  if (!college) {
    throw new AppError(400, "INVALID_COLLEGE", "Selected college was not found or is inactive");
  }

  let resolvedUsername: string;
  if (input.username) {
    const existingUsername = await prisma.profile.findUnique({
      where: { username: input.username },
      select: { id: true },
    });
    if (existingUsername) {
      throw new AppError(409, "USERNAME_TAKEN", "This username is already taken");
    }
    resolvedUsername = input.username;
  } else {
    resolvedUsername = await generateUniqueUsername(input.fullName, normalizedEmail);
  }

  const passwordHash = await hashPassword(input.password);
  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashToken(rawSessionToken);
  const sessionExpiresAt = getSessionExpiry();

  const rawVerifyToken = generateOpaqueToken(32);
  const verifyTokenHash = hashToken(rawVerifyToken);
  const verifyExpiresAt = getVerificationExpiry();

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        emailVerifiedAt: null,
        accountStatus: AccountStatus.ACTIVE,
        platformRole: PlatformRole.USER,
      },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        accountStatus: true,
        platformRole: true,
        createdAt: true,
      },
    });

    const profile = await tx.profile.create({
      data: {
        userId: user.id,
        fullName: input.fullName,
        username: resolvedUsername,
      },
    });

    const membership = await tx.collegeMembership.create({
      data: {
        userId: user.id,
        collegeId: college.id,
        role: CollegeRole.STUDENT,
        verificationStatus: CollegeVerificationStatus.PENDING,
        verifiedAt: null,
      },
      include: { college: true },
    });

    await tx.session.create({
      data: {
        userId: user.id,
        tokenHash: sessionTokenHash,
        expiresAt: sessionExpiresAt,
        userAgent: meta.userAgent ?? null,
        ipAddress: meta.ipAddress ?? null,
      },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: verifyTokenHash,
        expiresAt: verifyExpiresAt,
      },
    });

    return { user, profile, memberships: [membership] };
  });

  const emailDelivery = await sendVerificationEmail({
    to: created.user.email,
    fullName: created.profile.fullName,
    token: rawVerifyToken,
  });

  return {
    auth: sanitizeAuthPayload(created),
    sessionToken: rawSessionToken,
    sessionExpiresAt,
    emailDelivery,
  };
}

export async function loginStudent(
  input: { email: string; password: string },
  meta: SessionMeta,
): Promise<{
  auth: SanitizedAuthPayload;
  sessionToken: string;
  sessionExpiresAt: Date;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = input.email.trim().toLowerCase();

  const userRecord = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      profile: true,
      memberships: {
        include: { college: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!userRecord) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const passwordValid = await verifyPassword(input.password, userRecord.passwordHash);
  if (!passwordValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (userRecord.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(403, "ACCOUNT_INACTIVE", "This account is currently suspended or inactive");
  }

  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashToken(rawSessionToken);
  const sessionExpiresAt = getSessionExpiry();

  await prisma.session.create({
    data: {
      userId: userRecord.id,
      tokenHash: sessionTokenHash,
      expiresAt: sessionExpiresAt,
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
    },
  });

  return {
    auth: sanitizeAuthPayload({
      user: {
        id: userRecord.id,
        email: userRecord.email,
        emailVerifiedAt: userRecord.emailVerifiedAt,
        accountStatus: userRecord.accountStatus,
        platformRole: userRecord.platformRole,
        createdAt: userRecord.createdAt,
      },
      profile: userRecord.profile,
      memberships: userRecord.memberships,
    }),
    sessionToken: rawSessionToken,
    sessionExpiresAt,
  };
}

export async function logoutSession(sessionId: string): Promise<void> {
  const prisma = getPrismaClient();
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function logoutAllSessions(userId: string): Promise<void> {
  const prisma = getPrismaClient();
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function verifyEmailToken(rawToken: string): Promise<{
  emailVerifiedAt: Date;
  collegeVerifiedCount: number;
}> {
  const prisma = getPrismaClient();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const tokenRecord = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          emailVerifiedAt: true,
          accountStatus: true,
        },
      },
    },
  });

  if (!tokenRecord) {
    throw new AppError(400, "INVALID_VERIFICATION_TOKEN", "Verification link is invalid");
  }

  if (tokenRecord.usedAt !== null) {
    throw new AppError(
      400,
      "VERIFICATION_TOKEN_USED",
      "This verification link has already been used",
    );
  }

  if (tokenRecord.expiresAt <= now) {
    throw new AppError(
      400,
      "VERIFICATION_TOKEN_EXPIRED",
      "This verification link has expired. Please request a new one.",
    );
  }

  if (tokenRecord.user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(403, "ACCOUNT_INACTIVE", "Account is not active");
  }

  const emailDomain = tokenRecord.user.email.split("@")[1]?.toLowerCase() ?? "";

  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.emailVerificationToken.updateMany({
      where: {
        id: tokenRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      throw new AppError(
        400,
        "VERIFICATION_TOKEN_USED",
        "This verification link has already been used",
      );
    }

    const verifiedAt = tokenRecord.user.emailVerifiedAt ?? now;
    if (!tokenRecord.user.emailVerifiedAt) {
      await tx.user.update({
        where: { id: tokenRecord.user.id },
        data: { emailVerifiedAt: verifiedAt },
      });
    }

    // Separate concern: only verify college membership if the college has an active,
    // explicitly configured CollegeEmailDomain matching the user's verified email domain.
    let collegeVerifiedCount = 0;
    if (emailDomain) {
      const matchingDomain = await tx.collegeEmailDomain.findFirst({
        where: { domain: emailDomain, isActive: true },
        select: { collegeId: true },
      });

      if (matchingDomain) {
        const updatedMemberships = await tx.collegeMembership.updateMany({
          where: {
            userId: tokenRecord.user.id,
            collegeId: matchingDomain.collegeId,
            verificationStatus: CollegeVerificationStatus.PENDING,
          },
          data: {
            verificationStatus: CollegeVerificationStatus.VERIFIED,
            verifiedAt: now,
          },
        });
        collegeVerifiedCount = updatedMemberships.count;
      }
    }

    return { emailVerifiedAt: verifiedAt, collegeVerifiedCount };
  });

  return result;
}

export async function resendVerificationEmail(userId: string): Promise<EmailDeliveryResult> {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(404, "USER_NOT_FOUND", "Account not found");
  }

  if (user.emailVerifiedAt) {
    throw new AppError(400, "EMAIL_ALREADY_VERIFIED", "Your email address is already verified");
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = getVerificationExpiry();
  const now = new Date();

  await prisma.$transaction([
    prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    }),
  ]);

  return sendVerificationEmail({
    to: user.email,
    fullName: user.profile?.fullName ?? "Student",
    token: rawToken,
  });
}

export async function requestPasswordReset(email: string): Promise<{
  emailDelivery?: EmailDeliveryResult;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { profile: true },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
    return {};
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = getPasswordResetExpiry();
  const now = new Date();

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    }),
  ]);

  const emailDelivery = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.profile?.fullName ?? "Student",
    token: rawToken,
  });

  return { emailDelivery };
}

export async function resetPasswordWithToken(input: {
  token: string;
  newPassword: string;
}): Promise<void> {
  const prisma = getPrismaClient();
  const tokenHash = hashToken(input.token);
  const now = new Date();

  const tokenRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: {
      user: { select: { id: true, accountStatus: true } },
    },
  });

  if (!tokenRecord) {
    throw new AppError(400, "INVALID_RESET_TOKEN", "Password reset link is invalid");
  }

  if (tokenRecord.usedAt !== null) {
    throw new AppError(400, "RESET_TOKEN_USED", "This password reset link has already been used");
  }

  if (tokenRecord.expiresAt <= now) {
    throw new AppError(400, "RESET_TOKEN_EXPIRED", "This password reset link has expired");
  }

  if (tokenRecord.user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(403, "ACCOUNT_INACTIVE", "Account is not active");
  }

  const newPasswordHash = await hashPassword(input.newPassword);

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: {
        id: tokenRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      throw new AppError(400, "RESET_TOKEN_USED", "This password reset link has already been used");
    }

    await tx.user.update({
      where: { id: tokenRecord.user.id },
      data: { passwordHash: newPasswordHash },
    });

    await tx.session.updateMany({
      where: { userId: tokenRecord.user.id, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}

export async function changePassword(input: {
  userId: string;
  currentSessionId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, passwordHash: true, accountStatus: true },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(404, "USER_NOT_FOUND", "Account not found");
  }

  const valid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
  }

  if (input.currentPassword === input.newPassword) {
    throw new AppError(
      400,
      "PASSWORD_UNCHANGED",
      "New password must be different from your current password",
    );
  }

  const newPasswordHash = await hashPassword(input.newPassword);
  const now = new Date();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newPasswordHash },
    }),
    prisma.session.updateMany({
      where: {
        userId: user.id,
        id: { not: input.currentSessionId },
        revokedAt: null,
      },
      data: { revokedAt: now },
    }),
  ]);
}

export function isPrismaUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
