import { CollegeRole, CollegeVerificationStatus, getPrismaClient } from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";

export async function listActiveColleges(query?: string) {
  const prisma = getPrismaClient();
  const q = query?.trim();

  const colleges = await prisma.college.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { shortName: { contains: q, mode: "insensitive" } },
              { city: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      shortName: true,
      city: true,
      state: true,
      logoUrl: true,
      description: true,
      emailDomains: {
        where: { isActive: true },
        select: { domain: true },
      },
    },
  });

  return colleges.map((college) => ({
    id: college.id,
    name: college.name,
    slug: college.slug,
    shortName: college.shortName,
    city: college.city,
    state: college.state,
    logoUrl: college.logoUrl,
    description: college.description,
    configuredEmailDomainsCount: college.emailDomains.length,
  }));
}

export async function getCollegeBySlug(slug: string) {
  const prisma = getPrismaClient();
  const college = await prisma.college.findFirst({
    where: { slug: slug.trim().toLowerCase(), isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      shortName: true,
      city: true,
      state: true,
      logoUrl: true,
      description: true,
      emailDomains: {
        where: { isActive: true },
        select: { domain: true },
      },
    },
  });

  if (!college) {
    throw new AppError(404, "COLLEGE_NOT_FOUND", "College not found");
  }

  return {
    id: college.id,
    name: college.name,
    slug: college.slug,
    shortName: college.shortName,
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
      manualVerificationPlanned: true,
      note:
        domains.length > 0
          ? "Accounts verified with an approved institutional email domain are verified automatically."
          : "Official institutional email domains are not yet configured for this college. Your membership stays pending until domain verification or manual campus review is enabled.",
    },
  };
}

export async function getUserCollegeMemberships(userId: string) {
  const prisma = getPrismaClient();
  const memberships = await prisma.collegeMembership.findMany({
    where: { userId },
    include: { college: true },
    orderBy: { createdAt: "asc" },
  });

  return memberships.map((membership) => ({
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
      city: membership.college.city,
      state: membership.college.state,
      logoUrl: membership.college.logoUrl,
    },
  }));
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
    return {
      id: existing.id,
      collegeId: existing.collegeId,
      role: existing.role,
      verificationStatus: existing.verificationStatus,
      verifiedAt: existing.verifiedAt,
      createdAt: existing.createdAt,
      college: {
        id: existing.college.id,
        name: existing.college.name,
        slug: existing.college.slug,
        shortName: existing.college.shortName,
        city: existing.college.city,
        state: existing.college.state,
        logoUrl: existing.college.logoUrl,
      },
    };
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
      verificationStatus: domainMatches
        ? CollegeVerificationStatus.VERIFIED
        : CollegeVerificationStatus.PENDING,
      verifiedAt: domainMatches ? now : null,
    },
    include: { college: true },
  });

  return {
    id: created.id,
    collegeId: created.collegeId,
    role: created.role,
    verificationStatus: created.verificationStatus,
    verifiedAt: created.verifiedAt,
    createdAt: created.createdAt,
    college: {
      id: created.college.id,
      name: created.college.name,
      slug: created.college.slug,
      shortName: created.college.shortName,
      city: created.college.city,
      state: created.college.state,
      logoUrl: created.college.logoUrl,
    },
  };
}
