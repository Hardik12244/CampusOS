import { type CollegeMembershipStatus, getPrismaClient } from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import { deleteAvatarObject, uploadAvatarObject } from "../../services/storage/storage.service.js";
import { isPrismaUniqueConstraintError } from "../auth/auth.service.js";
import type { UpdateProfileInput } from "./profiles.schemas.js";

export async function getPublicProfileByUsername(username: string) {
  const prisma = getPrismaClient();
  const normalizedUsername = username.trim().toLowerCase();

  interface RawProfileRow {
    id: string;
    userId: string;
    fullName: string;
    username: string;
    profileImageUrl: string | null;
    bio: string | null;
    course: string | null;
    branch: string | null;
    graduationYear: number | null;
    skills: string[];
    interests: string[];
    profileCompletedAt: Date | string | null;
    createdAt: Date | string;
    colleges: Array<{
      id: string;
      name: string;
      slug: string;
      shortName: string | null;
      logoUrl: string | null;
      city: string | null;
      state: string | null;
      status: CollegeMembershipStatus;
      source: string;
      verificationStatus: string;
    }>;
  }

  const profileRows = await prisma.$queryRaw<RawProfileRow[]>`
    SELECT
      p."id",
      p."userId",
      p."fullName",
      p."username",
      p."profileImageUrl",
      p."bio",
      p."course",
      p."branch",
      p."graduationYear",
      p."skills",
      p."interests",
      p."profileCompletedAt",
      p."createdAt",
      COALESCE(m."colleges", '[]'::json) AS "colleges"
    FROM "profiles" p
    INNER JOIN "users" u ON u."id" = p."userId"
    LEFT JOIN LATERAL (
      SELECT json_agg(
        json_build_object(
          'id', c."id",
          'name', c."name",
          'slug', c."slug",
          'shortName', c."shortName",
          'logoUrl', c."logoUrl",
          'city', c."city",
          'state', c."state",
          'status', cm."status"::text,
          'source', cm."source"::text,
          'verificationStatus', cm."verificationStatus"::text
        )
        ORDER BY cm."createdAt" ASC
      ) AS "colleges"
      FROM "college_memberships" cm
      INNER JOIN "colleges" c ON c."id" = cm."collegeId"
      WHERE cm."userId" = p."userId"
        AND cm."status" = 'ACTIVE'::"CollegeMembershipStatus"
    ) m ON TRUE
    WHERE p."username" = ${normalizedUsername}
      AND u."accountStatus" = 'ACTIVE'::"AccountStatus"
    LIMIT 1
  `;

  const profile = profileRows[0];
  if (!profile) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "Student profile not found");
  }

  interface RawReviewRow {
    id: string;
    rating: number;
    comment: string | null;
    createdAt: Date | string;
    jobId: string;
    assignmentTitle: string;
    reviewerFullName: string | null;
    reviewerUsername: string | null;
    reviewerImageUrl: string | null;
    averageRating: number | null;
    reviewCount: number;
  }

  const [reviewAggRows, reviewRows] = await Promise.all([
    prisma.$queryRaw<Array<{ avgRating: number | null; reviewCount: number }>>`
      SELECT
        AVG("rating")::float8 AS "avgRating",
        COUNT(*)::int AS "reviewCount"
      FROM "job_reviews"
      WHERE "revieweeId" = ${profile.userId}
    `,
    prisma.$queryRaw<RawReviewRow[]>`
      SELECT
        jr."id",
        jr."rating",
        jr."comment",
        jr."createdAt",
        ja."id" AS "jobId",
        ar."title" AS "assignmentTitle",
        rp."fullName" AS "reviewerFullName",
        rp."username" AS "reviewerUsername",
        rp."profileImageUrl" AS "reviewerImageUrl"
      FROM "job_reviews" jr
      INNER JOIN "job_agreements" ja ON ja."id" = jr."jobId"
      INNER JOIN "assignment_requests" ar ON ar."id" = ja."assignmentRequestId"
      LEFT JOIN "profiles" rp ON rp."userId" = jr."reviewerId"
      WHERE jr."revieweeId" = ${profile.userId}
      ORDER BY jr."createdAt" DESC
      LIMIT 20
    `,
  ]);

  const agg = reviewAggRows[0] ?? { avgRating: null, reviewCount: 0 };

  return {
    id: profile.id,
    userId: profile.userId,
    fullName: profile.fullName,
    username: profile.username,
    profileImageUrl: profile.profileImageUrl,
    bio: profile.bio,
    course: profile.course,
    branch: profile.branch,
    graduationYear: profile.graduationYear,
    skills: Array.isArray(profile.skills) ? profile.skills : [],
    interests: Array.isArray(profile.interests) ? profile.interests : [],
    profileCompletedAt: profile.profileCompletedAt ? new Date(profile.profileCompletedAt) : null,
    createdAt: new Date(profile.createdAt),
    colleges: profile.colleges ?? [],
    ratingSummary: {
      averageRating: agg.avgRating !== null ? Math.round(agg.avgRating * 10) / 10 : null,
      reviewCount: agg.reviewCount ?? 0,
    },
    reviews: reviewRows.map((row) => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      createdAt: new Date(row.createdAt),
      jobId: row.jobId,
      assignmentTitle: row.assignmentTitle,
      reviewer: row.reviewerUsername
        ? {
            fullName: row.reviewerFullName ?? "CampusOS Student",
            username: row.reviewerUsername,
            profileImageUrl: row.reviewerImageUrl,
          }
        : {
            fullName: "CampusOS Student",
            username: "student",
            profileImageUrl: null,
          },
    })),
  };
}

export async function checkUsernameAvailability(params: {
  username: string;
  currentUserId: string;
}): Promise<{ available: boolean }> {
  const prisma = getPrismaClient();
  const existing = await prisma.profile.findUnique({
    where: { username: params.username.trim().toLowerCase() },
    select: { userId: true },
  });

  if (!existing || existing.userId === params.currentUserId) {
    return { available: true };
  }

  return { available: false };
}

export async function updateOwnProfile(userId: string, input: UpdateProfileInput) {
  const prisma = getPrismaClient();

  const existing = await prisma.profile.findUnique({
    where: { userId },
  });

  if (!existing) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "Profile not found");
  }

  if (input.username && input.username !== existing.username) {
    const conflict = await prisma.profile.findUnique({
      where: { username: input.username },
      select: { userId: true },
    });
    if (conflict && conflict.userId !== userId) {
      throw new AppError(409, "USERNAME_TAKEN", "This username is already taken");
    }
  }

  try {
    const updated = await prisma.profile.update({
      where: { userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.course !== undefined ? { course: input.course } : {}),
        ...(input.branch !== undefined ? { branch: input.branch } : {}),
        ...(input.graduationYear !== undefined ? { graduationYear: input.graduationYear } : {}),
        ...(input.skills !== undefined ? { skills: input.skills } : {}),
        ...(input.interests !== undefined ? { interests: input.interests } : {}),
        ...(input.completeOnboarding && !existing.profileCompletedAt
          ? { profileCompletedAt: new Date() }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        profileImageUrl: true,
        bio: true,
        course: true,
        branch: true,
        graduationYear: true,
        skills: true,
        interests: true,
        profileCompletedAt: true,
        updatedAt: true,
      },
    });

    return updated;
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new AppError(409, "USERNAME_TAKEN", "This username is already taken");
    }
    throw error;
  }
}

export async function updateOwnAvatar(params: {
  userId: string;
  buffer: Buffer;
  declaredMimeType?: string;
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.profile.findUnique({
    where: { userId: params.userId },
    select: { id: true, profileImageKey: true },
  });

  if (!existing) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "Profile not found");
  }

  const uploaded = await uploadAvatarObject({
    userId: params.userId,
    buffer: params.buffer,
    ...(params.declaredMimeType ? { declaredMimeType: params.declaredMimeType } : {}),
  });

  try {
    const updated = await prisma.profile.update({
      where: { userId: params.userId },
      data: {
        profileImageUrl: uploaded.url,
        profileImageKey: uploaded.key,
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        profileImageUrl: true,
        bio: true,
        course: true,
        branch: true,
        graduationYear: true,
        skills: true,
        interests: true,
        profileCompletedAt: true,
      },
    });

    if (existing.profileImageKey && existing.profileImageKey !== uploaded.key) {
      await deleteAvatarObject(existing.profileImageKey).catch(() => undefined);
    }

    return updated;
  } catch (error) {
    await deleteAvatarObject(uploaded.key).catch(() => undefined);
    throw error;
  }
}

export async function removeOwnAvatar(userId: string) {
  const prisma = getPrismaClient();

  const existing = await prisma.profile.findUnique({
    where: { userId },
    select: { id: true, profileImageKey: true },
  });

  if (!existing) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "Profile not found");
  }

  const updated = await prisma.profile.update({
    where: { userId },
    data: {
      profileImageUrl: null,
      profileImageKey: null,
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      profileImageUrl: true,
      bio: true,
      course: true,
      branch: true,
      graduationYear: true,
      skills: true,
      interests: true,
      profileCompletedAt: true,
    },
  });

  if (existing.profileImageKey) {
    await deleteAvatarObject(existing.profileImageKey).catch(() => undefined);
  }

  return updated;
}
