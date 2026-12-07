import { AccountStatus, CollegeMembershipStatus, getPrismaClient } from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import { deleteAvatarObject, uploadAvatarObject } from "../../services/storage/storage.service.js";
import { isPrismaUniqueConstraintError } from "../auth/auth.service.js";
import type { UpdateProfileInput } from "./profiles.schemas.js";

export async function getPublicProfileByUsername(username: string) {
  const prisma = getPrismaClient();
  const normalizedUsername = username.trim().toLowerCase();

  const profile = await prisma.profile.findUnique({
    where: { username: normalizedUsername },
    select: {
      id: true,
      userId: true,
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
      createdAt: true,
      user: {
        select: {
          accountStatus: true,
          memberships: {
            where: { status: CollegeMembershipStatus.ACTIVE },
            orderBy: { createdAt: "asc" },
            select: {
              status: true,
              source: true,
              verificationStatus: true,
              college: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  shortName: true,
                  logoUrl: true,
                  city: true,
                  state: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!profile || profile.user.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(404, "PROFILE_NOT_FOUND", "Student profile not found");
  }

  const [reviewAgg, reviewRows] = await Promise.all([
    prisma.jobReview.aggregate({
      where: { revieweeId: profile.userId },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.jobReview.findMany({
      where: { revieweeId: profile.userId },
      orderBy: [{ createdAt: "desc" }],
      take: 20,
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        job: {
          select: {
            id: true,
            assignmentRequest: {
              select: { title: true },
            },
          },
        },
        reviewer: {
          select: {
            profile: {
              select: {
                fullName: true,
                username: true,
                profileImageUrl: true,
              },
            },
          },
        },
      },
    }),
  ]);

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
    skills: profile.skills,
    interests: profile.interests,
    profileCompletedAt: profile.profileCompletedAt,
    createdAt: profile.createdAt,
    colleges: profile.user.memberships.map((membership) => ({
      ...membership.college,
      status: membership.status,
      source: membership.source,
      verificationStatus: membership.verificationStatus,
    })),
    ratingSummary: {
      averageRating:
        reviewAgg._avg.rating !== null ? Math.round(reviewAgg._avg.rating * 10) / 10 : null,
      reviewCount: reviewAgg._count._all,
    },
    reviews: reviewRows.map((row) => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.createdAt,
      jobId: row.job.id,
      assignmentTitle: row.job.assignmentRequest.title,
      reviewer: row.reviewer.profile ?? {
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
