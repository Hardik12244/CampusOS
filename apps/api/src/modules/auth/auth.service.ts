import crypto from "node:crypto";
import {
  AccountStatus,
  CollegeMembershipSource,
  CollegeMembershipStatus,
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
import type { AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  sendPasswordResetEmail,
  sendVerificationOtpEmail,
} from "../../services/email/email.service.js";
import type { EmailDeliveryResult } from "../../services/email/email.types.js";
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashOtp,
  hashPassword,
  hashToken,
  timingSafeHexEqual,
  verifyPassword,
} from "../../utils/crypto.js";
import { provisionDefaultLaunchPlansForUser } from "../monetisation/monetisation.service.js";
import { RESERVED_USERNAMES } from "./auth.schemas.js";

// Precomputed dummy Argon2id hash used to equalize login timing when account does not exist.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export interface SanitizedMembership {
  id: string;
  collegeId: string;
  role: CollegeRole;
  status: CollegeMembershipStatus;
  source: CollegeMembershipSource;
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
    restrictedUntil: Date | null;
    restrictionReason: string | null;
    hasPassword: boolean;
    googleLinked: boolean;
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
    upiId: string | null;
    upiQrUrl: string | null;
    upiVisibility: string;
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
      restrictedUntil: input.user.restrictedUntil,
      restrictionReason: input.user.restrictionReason,
      hasPassword: input.user.hasPassword,
      googleLinked: input.user.googleLinked,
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
          upiId: input.profile.upiId,
          upiQrUrl: input.profile.upiQrUrl,
          upiVisibility: input.profile.upiVisibility,
          profileCompletedAt: input.profile.profileCompletedAt,
        }
      : null,
    memberships: input.memberships.map((membership) => ({
      id: membership.id,
      collegeId: membership.collegeId,
      role: membership.role,
      status: membership.status,
      source: membership.source,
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

export function getSessionExpiry(): Date {
  return new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);
}

function getOtpExpiry(): Date {
  return new Date(Date.now() + env.otpTtlMinutes * 60 * 1000);
}

function getPasswordResetExpiry(): Date {
  return new Date(Date.now() + env.passwordResetTtlMinutes * 60 * 1000);
}

export function deriveDefaultDisplayName(email: string): string {
  const localPart = email.split("@")[0] ?? "";
  const tokens = localPart
    .split(/[._-]+/)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, ""))
    .filter((part) => part.length > 0 && !/^\d+$/.test(part));

  if (tokens.length === 0) {
    return "CampusOS Student";
  }

  return tokens
    .slice(0, 3)
    .map((token) => `${token.charAt(0).toUpperCase()}${token.slice(1).toLowerCase()}`)
    .join(" ")
    .slice(0, 80);
}

function buildBaseUsername(email: string): string {
  const fallback = email
    .split("@")[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);

  let candidate = fallback && fallback.length >= 3 ? fallback : `student_${fallback || "user"}`;
  if (!/^[a-z0-9]/.test(candidate)) {
    candidate = `u_${candidate}`;
  }
  if (RESERVED_USERNAMES.has(candidate)) {
    candidate = `${candidate}_user`;
  }
  return candidate.slice(0, 24);
}

export async function generateUniqueUsername(email: string): Promise<string> {
  const prisma = getPrismaClient();
  const base = buildBaseUsername(email);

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

async function resolveServerControlledCollege(email: string): Promise<{
  college: College;
  matchedByEmailDomain: boolean;
} | null> {
  const prisma = getPrismaClient();
  const emailDomain = email.split("@")[1]?.toLowerCase() ?? "";

  if (emailDomain) {
    const domainMatch = await prisma.collegeEmailDomain.findFirst({
      where: {
        domain: emailDomain,
        isActive: true,
        college: { isActive: true },
      },
      include: { college: true },
    });

    if (domainMatch) {
      return { college: domainMatch.college, matchedByEmailDomain: true };
    }
  }

  if (env.defaultPilotCollegeSlug) {
    const pilotCollege = await prisma.college.findFirst({
      where: { slug: env.defaultPilotCollegeSlug, isActive: true },
    });
    if (pilotCollege) {
      return { college: pilotCollege, matchedByEmailDomain: false };
    }
  }

  return null;
}

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

export async function registerStudent(input: { email: string; password: string }): Promise<{
  email: string;
  collegeAssigned: boolean;
  collegeName: string | null;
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

  const resolvedCollege = await resolveServerControlledCollege(normalizedEmail);
  const assignedCollege = resolvedCollege?.college ?? null;
  const defaultDisplayName = deriveDefaultDisplayName(normalizedEmail);
  const generatedUsername = await generateUniqueUsername(normalizedEmail);
  const passwordHash = await hashPassword(input.password);

  const userId = `usr_${crypto.randomBytes(12).toString("hex")}`;
  const rawOtp = generateNumericOtp(6);
  const otpHash = hashOtp(userId, rawOtp);
  const otpExpiresAt = getOtpExpiry();

  await prisma.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        id: userId,
        email: normalizedEmail,
        passwordHash,
        emailVerifiedAt: null,
        accountStatus: AccountStatus.ACTIVE,
        platformRole: PlatformRole.USER,
      },
    });

    await tx.profile.create({
      data: {
        userId,
        fullName: defaultDisplayName,
        username: generatedUsername,
      },
    });

    if (assignedCollege) {
      await tx.collegeMembership.create({
        data: {
          userId,
          collegeId: assignedCollege.id,
          role: CollegeRole.STUDENT,
          status: CollegeMembershipStatus.ACTIVE,
          source: resolvedCollege?.matchedByEmailDomain
            ? CollegeMembershipSource.EMAIL_DOMAIN
            : CollegeMembershipSource.SELF_DECLARED,
          verificationStatus: CollegeVerificationStatus.PENDING,
          verifiedAt: null,
        },
      });
    }

    await tx.emailVerificationToken.create({
      data: {
        userId,
        tokenHash: otpHash,
        attemptCount: 0,
        expiresAt: otpExpiresAt,
      },
    });

    await provisionDefaultLaunchPlansForUser(tx, userId);
  });

  const emailDelivery = await sendVerificationOtpEmail({
    to: normalizedEmail,
    otp: rawOtp,
  });

  return {
    email: normalizedEmail,
    collegeAssigned: Boolean(assignedCollege),
    collegeName: assignedCollege?.name ?? null,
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
        where: { status: CollegeMembershipStatus.ACTIVE },
        include: { college: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!userRecord) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (!userRecord.passwordHash) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError(
      401,
      "GOOGLE_AUTH_REQUIRED",
      "This account uses Google sign-in. Click Continue with Google or reset your password.",
    );
  }

  const passwordValid = await verifyPassword(input.password, userRecord.passwordHash);
  if (!passwordValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (userRecord.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(403, "ACCOUNT_INACTIVE", "This account is currently suspended or inactive");
  }

  if (!userRecord.emailVerifiedAt) {
    throw new AppError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email address with your OTP before logging in",
    );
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
        restrictedUntil: userRecord.restrictedUntil,
        restrictionReason: userRecord.restrictionReason,
        hasPassword: Boolean(userRecord.passwordHash),
        googleLinked: Boolean(userRecord.googleSub),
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

export async function verifyEmailOtp(input: { email: string; otp: string }): Promise<{
  emailVerifiedAt: Date;
  collegeVerifiedCount: number;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = input.email.trim().toLowerCase();
  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
      accountStatus: true,
    },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(400, "INVALID_OTP", "Invalid or expired verification code");
  }

  if (user.emailVerifiedAt) {
    throw new AppError(
      400,
      "EMAIL_ALREADY_VERIFIED",
      "Your email address is already verified. Please log in.",
    );
  }

  const otpRecord = await prisma.emailVerificationToken.findFirst({
    where: { userId: user.id, usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!otpRecord) {
    throw new AppError(400, "INVALID_OTP", "Invalid or expired verification code");
  }

  if (otpRecord.expiresAt <= now) {
    throw new AppError(
      400,
      "OTP_EXPIRED",
      "This verification code has expired. Please request a new code.",
    );
  }

  if (otpRecord.attemptCount >= env.otpMaxAttempts) {
    await prisma.emailVerificationToken.updateMany({
      where: { id: otpRecord.id, usedAt: null },
      data: { usedAt: now },
    });
    throw new AppError(
      429,
      "OTP_TOO_MANY_ATTEMPTS",
      "Too many incorrect attempts. Please request a new verification code.",
    );
  }

  const candidateHash = hashOtp(user.id, input.otp.trim());
  const matches = timingSafeHexEqual(otpRecord.tokenHash, candidateHash);

  if (!matches) {
    const nextAttemptCount = otpRecord.attemptCount + 1;
    await prisma.emailVerificationToken.update({
      where: { id: otpRecord.id },
      data: {
        attemptCount: nextAttemptCount,
        ...(nextAttemptCount >= env.otpMaxAttempts ? { usedAt: now } : {}),
      },
    });

    if (nextAttemptCount >= env.otpMaxAttempts) {
      throw new AppError(
        429,
        "OTP_TOO_MANY_ATTEMPTS",
        "Too many incorrect attempts. Please request a new verification code.",
      );
    }

    throw new AppError(400, "INVALID_OTP", "Incorrect verification code. Please try again.");
  }

  const emailDomain = user.email.split("@")[1]?.toLowerCase() ?? "";

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.emailVerificationToken.updateMany({
      where: {
        id: otpRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      throw new AppError(
        400,
        "OTP_ALREADY_USED",
        "This verification code has already been used. Please request a new code.",
      );
    }

    await tx.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    });

    await tx.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: now },
    });

    // Separate concern: only verify college membership if an active CollegeEmailDomain
    // explicitly matches the verified email's domain.
    let collegeVerifiedCount = 0;
    if (emailDomain) {
      const matchingDomain = await tx.collegeEmailDomain.findFirst({
        where: { domain: emailDomain, isActive: true },
        select: { collegeId: true },
      });

      if (matchingDomain) {
        const updatedMemberships = await tx.collegeMembership.updateMany({
          where: {
            userId: user.id,
            collegeId: matchingDomain.collegeId,
            status: CollegeMembershipStatus.ACTIVE,
            verificationStatus: CollegeVerificationStatus.PENDING,
          },
          data: {
            source: CollegeMembershipSource.EMAIL_DOMAIN,
            verificationStatus: CollegeVerificationStatus.VERIFIED,
            verifiedAt: now,
          },
        });
        collegeVerifiedCount = updatedMemberships.count;
      }
    }

    return { emailVerifiedAt: now, collegeVerifiedCount };
  });
}

export async function resendVerificationOtp(email: string): Promise<{
  emailDelivery: EmailDeliveryResult;
}> {
  const prisma = getPrismaClient();
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
      accountStatus: true,
    },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
    return {
      emailDelivery: {
        delivered: false,
        provider: env.emailProvider,
      },
    };
  }

  if (user.emailVerifiedAt) {
    throw new AppError(
      400,
      "EMAIL_ALREADY_VERIFIED",
      "Your email address is already verified. Please log in.",
    );
  }

  const now = new Date();
  if (env.otpResendCooldownSeconds > 0) {
    const latestOtp = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    if (latestOtp) {
      const elapsedMs = now.getTime() - latestOtp.createdAt.getTime();
      const cooldownMs = env.otpResendCooldownSeconds * 1000;
      if (elapsedMs < cooldownMs) {
        const retryAfter = Math.ceil((cooldownMs - elapsedMs) / 1000);
        throw new AppError(
          429,
          "OTP_RESEND_COOLDOWN",
          `Please wait ${retryAfter} seconds before requesting another verification code.`,
        );
      }
    }
  }

  const rawOtp = generateNumericOtp(6);
  const otpHash = hashOtp(user.id, rawOtp);
  const expiresAt = getOtpExpiry();

  await prisma.$transaction([
    prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: otpHash,
        attemptCount: 0,
        expiresAt,
      },
    }),
  ]);

  const emailDelivery = await sendVerificationOtpEmail({
    to: user.email,
    otp: rawOtp,
  });

  return { emailDelivery };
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

  if (!user.passwordHash) {
    throw new AppError(
      400,
      "PASSWORD_NOT_SET",
      "This account signs in with Google and does not have a password yet. Use Forgot Password to set one.",
    );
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
