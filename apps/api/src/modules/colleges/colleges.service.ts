import {
  CollegeMembershipReportStatus,
  CollegeMembershipSource,
  CollegeMembershipStatus,
  CollegeRole,
  CollegeVerificationStatus,
  type College,
  type CollegeMembership,
  type Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import { logger } from "../../utils/logger.js";

export interface ListActiveCollegesParams {
  search?: string;
  page?: number;
  limit?: number;
}

const COLLEGE_LIST_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortName: true,
  university: true,
  city: true,
  state: true,
  logoUrl: true,
  description: true,
  emailDomains: {
    where: { isActive: true },
    select: { domain: true },
  },
} satisfies Prisma.CollegeSelect;

type SelectedCollegeRow = Prisma.CollegeGetPayload<{ select: typeof COLLEGE_LIST_SELECT }>;

function scoreCollegeMatch(college: SelectedCollegeRow, normalizedSearch: string): number {
  const query = normalizedSearch.toLowerCase();
  const shortName = (college.shortName ?? "").toLowerCase();
  const slug = college.slug.toLowerCase();
  const name = college.name.toLowerCase();
  const university = (college.university ?? "").toLowerCase();
  const city = (college.city ?? "").toLowerCase();

  if (shortName === query || slug === query) return 0;
  if (shortName.startsWith(query) || slug.startsWith(query)) return 1;
  if (name === query) return 2;
  if (name.startsWith(query)) return 3;
  if (shortName.includes(query)) return 4;
  if (name.includes(query)) return 5;
  if (university.includes(query)) return 6;
  if (city.includes(query)) return 7;
  return 8;
}

export async function listActiveColleges(params: ListActiveCollegesParams = {}) {
  const prisma = getPrismaClient();
  const page = params.page ?? 1;
  const limit = params.limit ?? 25;
  const normalizedSearch = params.search?.trim().replace(/\s+/g, " ") ?? "";
  const tokens = normalizedSearch
    ? normalizedSearch
        .split(" ")
        .map((token) => token.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const where: Prisma.CollegeWhereInput = {
    isActive: true,
    ...(tokens.length > 0
      ? {
          AND: tokens.map((token) => ({
            OR: [
              { name: { contains: token, mode: "insensitive" } },
              { shortName: { contains: token, mode: "insensitive" } },
              { university: { contains: token, mode: "insensitive" } },
              { city: { contains: token, mode: "insensitive" } },
              { state: { contains: token, mode: "insensitive" } },
              { slug: { contains: token, mode: "insensitive" } },
            ],
          })),
        }
      : {}),
  };

  try {
    const total = await prisma.college.count({ where });
    const offset = (page - 1) * limit;

    let rows: SelectedCollegeRow[];
    if (tokens.length > 0 && total <= 200) {
      const matched = await prisma.college.findMany({
        where,
        orderBy: [{ name: "asc" }],
        take: 200,
        select: COLLEGE_LIST_SELECT,
      });

      matched.sort((a, b) => {
        const diff =
          scoreCollegeMatch(a, normalizedSearch) - scoreCollegeMatch(b, normalizedSearch);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });

      rows = matched.slice(offset, offset + limit);
    } else {
      rows = await prisma.college.findMany({
        where,
        orderBy: [{ name: "asc" }],
        skip: offset,
        take: limit,
        select: COLLEGE_LIST_SELECT,
      });
    }

    const seenIds = new Set<string>();
    const colleges = [];
    for (const college of rows) {
      if (seenIds.has(college.id)) {
        continue;
      }
      seenIds.add(college.id);
      colleges.push({
        id: college.id,
        name: college.name,
        slug: college.slug,
        shortName: college.shortName,
        university: college.university,
        city: college.city,
        state: college.state,
        logoUrl: college.logoUrl,
        description: college.description,
        configuredEmailDomainsCount: college.emailDomains.length,
      });
    }

    return {
      colleges,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + colleges.length < total,
      },
    };
  } catch (error) {
    logger.error("Failed to fetch colleges from database", {
      search: normalizedSearch || undefined,
      page,
      limit,
      message: error instanceof Error ? error.message : "Unknown database error",
    });
    throw new AppError(
      503,
      "COLLEGES_UNAVAILABLE",
      "Unable to load colleges right now. Please try again.",
    );
  }
}

export async function getCollegeBySlug(slug: string) {
  const prisma = getPrismaClient();
  const college = await prisma.college.findFirst({
    where: { slug: slug.trim().toLowerCase(), isActive: true },
    select: COLLEGE_LIST_SELECT,
  });

  if (!college) {
    throw new AppError(404, "COLLEGE_NOT_FOUND", "College not found");
  }

  return {
    id: college.id,
    name: college.name,
    slug: college.slug,
    shortName: college.shortName,
    university: college.university,
    city: college.city,
    state: college.state,
    logoUrl: college.logoUrl,
    description: college.description,
    configuredEmailDomains: college.emailDomains.map((entry) => entry.domain),
  };
}

export async function getCollegeVerificationOptions(collegeId: string) {
  const prisma = getPrismaClient();
  const college = await prisma.college.findFirst({
    where: { id: collegeId, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      shortName: true,
      emailDomains: {
        where: { isActive: true },
        select: { domain: true },
      },
    },
  });

  if (!college) {
    throw new AppError(404, "COLLEGE_NOT_FOUND", "College not found");
  }

  const domains = college.emailDomains.map((entry) => entry.domain);

  return {
    college: {
      id: college.id,
      name: college.name,
      slug: college.slug,
      shortName: college.shortName,
    },
    verificationOptions: {
      emailDomainVerificationAvailable: domains.length > 0,
      allowedEmailDomains: domains,
      manualVerificationPlanned: false,
      note:
        domains.length > 0
          ? "Selecting this college grants immediate active membership. Institutional email domains are also recognized automatically."
          : "Selecting this college grants immediate active student membership as a self-declared campus member.",
    },
  };
}

function serializeMembership(membership: CollegeMembership & { college: College }) {
  return {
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
  };
}

export async function getUserCollegeMemberships(userId: string) {
  const prisma = getPrismaClient();
  const memberships = await prisma.collegeMembership.findMany({
    where: { userId, status: CollegeMembershipStatus.ACTIVE },
    include: { college: true },
    orderBy: { createdAt: "asc" },
  });

  return memberships.map(serializeMembership);
}

export async function selectCollegeMembership(params: {
  userId: string;
  userEmail: string;
  emailVerifiedAt: Date | null;
  collegeId: string;
}) {
  const prisma = getPrismaClient();

  const college = await prisma.college.findFirst({
    where: { id: params.collegeId, isActive: true },
    include: {
      emailDomains: {
        where: { isActive: true },
      },
    },
  });

  if (!college) {
    throw new AppError(400, "INVALID_COLLEGE", "Selected college was not found or is inactive");
  }

  const existing = await prisma.collegeMembership.findUnique({
    where: {
      userId_collegeId: {
        userId: params.userId,
        collegeId: college.id,
      },
    },
    include: { college: true },
  });

  if (existing) {
    if (existing.status === CollegeMembershipStatus.REMOVED) {
      throw new AppError(
        403,
        "MEMBERSHIP_REMOVED",
        "Your membership for this college was removed by an administrator.",
      );
    }
    return serializeMembership(existing);
  }

  const emailDomain = params.userEmail.split("@")[1]?.toLowerCase() ?? "";
  const domainMatches =
    Boolean(params.emailVerifiedAt) &&
    college.emailDomains.some((entry) => entry.domain.toLowerCase() === emailDomain);

  const now = new Date();
  const created = await prisma.collegeMembership.create({
    data: {
      userId: params.userId,
      collegeId: college.id,
      role: CollegeRole.STUDENT,
      status: CollegeMembershipStatus.ACTIVE,
      source: domainMatches
        ? CollegeMembershipSource.EMAIL_DOMAIN
        : CollegeMembershipSource.SELF_DECLARED,
      verificationStatus: domainMatches
        ? CollegeVerificationStatus.VERIFIED
        : CollegeVerificationStatus.PENDING,
      verifiedAt: domainMatches ? now : null,
    },
    include: { college: true },
  });

  return serializeMembership(created);
}

export async function changeSelectedCollege(params: {
  userId: string;
  userEmail: string;
  emailVerifiedAt: Date | null;
  collegeId: string;
}) {
  const prisma = getPrismaClient();

  const college = await prisma.college.findFirst({
    where: { id: params.collegeId, isActive: true },
    include: {
      emailDomains: {
        where: { isActive: true },
      },
    },
  });

  if (!college) {
    throw new AppError(400, "INVALID_COLLEGE", "Selected college was not found or is inactive");
  }

  const existingTarget = await prisma.collegeMembership.findUnique({
    where: {
      userId_collegeId: {
        userId: params.userId,
        collegeId: college.id,
      },
    },
    include: { college: true },
  });

  if (existingTarget?.status === CollegeMembershipStatus.REMOVED) {
    throw new AppError(
      403,
      "MEMBERSHIP_REMOVED",
      "Your membership for this college was removed by an administrator.",
    );
  }

  const emailDomain = params.userEmail.split("@")[1]?.toLowerCase() ?? "";
  const domainMatches =
    Boolean(params.emailVerifiedAt) &&
    college.emailDomains.some((entry) => entry.domain.toLowerCase() === emailDomain);
  const now = new Date();

  const membership = await prisma.$transaction(async (tx) => {
    await tx.collegeMembership.deleteMany({
      where: {
        userId: params.userId,
        collegeId: { not: college.id },
        status: CollegeMembershipStatus.ACTIVE,
        role: CollegeRole.STUDENT,
      },
    });

    if (existingTarget) {
      return existingTarget;
    }

    return tx.collegeMembership.create({
      data: {
        userId: params.userId,
        collegeId: college.id,
        role: CollegeRole.STUDENT,
        status: CollegeMembershipStatus.ACTIVE,
        source: domainMatches
          ? CollegeMembershipSource.EMAIL_DOMAIN
          : CollegeMembershipSource.SELF_DECLARED,
        verificationStatus: domainMatches
          ? CollegeVerificationStatus.VERIFIED
          : CollegeVerificationStatus.PENDING,
        verifiedAt: domainMatches ? now : null,
      },
      include: { college: true },
    });
  });

  return serializeMembership(membership);
}

export async function reportIncorrectCollegeMembership(params: {
  reporterUserId: string;
  reportedUserId: string;
  collegeId: string;
  reason: string;
}) {
  if (params.reporterUserId === params.reportedUserId) {
    throw new AppError(
      400,
      "CANNOT_REPORT_SELF",
      "You can change your own college from Account Settings.",
    );
  }

  const prisma = getPrismaClient();

  const targetMembership = await prisma.collegeMembership.findFirst({
    where: {
      userId: params.reportedUserId,
      collegeId: params.collegeId,
      status: CollegeMembershipStatus.ACTIVE,
    },
    select: { id: true },
  });

  if (!targetMembership) {
    throw new AppError(
      404,
      "MEMBERSHIP_NOT_FOUND",
      "Active college membership not found for this student.",
    );
  }

  const existingOpen = await prisma.collegeMembershipReport.findFirst({
    where: {
      reporterUserId: params.reporterUserId,
      reportedUserId: params.reportedUserId,
      collegeId: params.collegeId,
      status: CollegeMembershipReportStatus.OPEN,
    },
    select: { id: true },
  });

  if (existingOpen) {
    throw new AppError(
      409,
      "REPORT_ALREADY_OPEN",
      "You have already submitted an open report for this membership.",
    );
  }

  const report = await prisma.collegeMembershipReport.create({
    data: {
      reporterUserId: params.reporterUserId,
      reportedUserId: params.reportedUserId,
      collegeId: params.collegeId,
      reason: params.reason.trim(),
      status: CollegeMembershipReportStatus.OPEN,
    },
    select: {
      id: true,
      reportedUserId: true,
      collegeId: true,
      reason: true,
      status: true,
      createdAt: true,
    },
  });

  return report;
}
