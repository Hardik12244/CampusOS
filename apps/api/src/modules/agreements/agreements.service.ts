import {
  AssignmentRequestStatus,
  JobAgreementStatus,
  type Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { MyAgreementsQuery } from "./agreements.schemas.js";

const PUBLIC_PROFILE_SELECT = {
  fullName: true,
  username: true,
  profileImageUrl: true,
  bio: true,
  course: true,
  branch: true,
  graduationYear: true,
} satisfies Prisma.ProfileSelect;

const AGREEMENT_SELECT = {
  id: true,
  assignmentRequestId: true,
  acceptedBidId: true,
  requesterId: true,
  providerId: true,
  collegeId: true,
  agreedPricePaise: true,
  agreedDeadline: true,
  requirementsSnapshot: true,
  additionalConditions: true,
  status: true,
  jobStatus: true,
  handoverMethod: true,
  handoverLocation: true,
  handoverScheduledAt: true,
  readyForHandoverAt: true,
  lastActivityAt: true,
  createdAt: true,
  updatedAt: true,
  assignmentRequest: {
    select: {
      id: true,
      title: true,
      category: true,
      budgetPaise: true,
      deadline: true,
      status: true,
      deletedAt: true,
      college: {
        select: {
          id: true,
          name: true,
          slug: true,
          shortName: true,
        },
      },
    },
  },
  acceptedBid: {
    select: {
      id: true,
      proposedPricePaise: true,
      message: true,
      acceptedAt: true,
      createdAt: true,
    },
  },
  requester: {
    select: {
      id: true,
      profile: {
        select: PUBLIC_PROFILE_SELECT,
      },
    },
  },
  provider: {
    select: {
      id: true,
      profile: {
        select: PUBLIC_PROFILE_SELECT,
      },
    },
  },
} satisfies Prisma.JobAgreementSelect;

type AgreementRow = Prisma.JobAgreementGetPayload<{ select: typeof AGREEMENT_SELECT }>;

function formatPublicUser(
  profile: {
    fullName: string;
    username: string;
    profileImageUrl: string | null;
    bio: string | null;
    course: string | null;
    branch: string | null;
    graduationYear: number | null;
  } | null,
) {
  return profile
    ? {
        fullName: profile.fullName,
        username: profile.username,
        profileImageUrl: profile.profileImageUrl,
        bio: profile.bio,
        course: profile.course,
        branch: profile.branch,
        graduationYear: profile.graduationYear,
      }
    : {
        fullName: "CampusOS Student",
        username: "student",
        profileImageUrl: null,
        bio: null,
        course: null,
        branch: null,
        graduationYear: null,
      };
}

export function serializeAgreement(row: AgreementRow, currentUserId: string) {
  return {
    id: row.id,
    assignmentRequestId: row.assignmentRequestId,
    acceptedBidId: row.acceptedBidId,
    requesterId: row.requesterId,
    providerId: row.providerId,
    collegeId: row.collegeId,
    agreedPricePaise: row.agreedPricePaise,
    agreedDeadline: row.agreedDeadline,
    requirementsSnapshot: row.requirementsSnapshot,
    additionalConditions: row.additionalConditions,
    status: row.status,
    jobStatus: row.jobStatus,
    handoverMethod: row.handoverMethod,
    handoverLocation: row.handoverLocation,
    handoverScheduledAt: row.handoverScheduledAt,
    readyForHandoverAt: row.readyForHandoverAt,
    lastActivityAt: row.lastActivityAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    viewerRole: row.requesterId === currentUserId ? ("REQUESTER" as const) : ("PROVIDER" as const),
    assignmentRequest: {
      id: row.assignmentRequest.id,
      title: row.assignmentRequest.title,
      category: row.assignmentRequest.category,
      budgetPaise: row.assignmentRequest.budgetPaise,
      deadline: row.assignmentRequest.deadline,
      status: row.assignmentRequest.status,
      college: row.assignmentRequest.college,
    },
    acceptedBid: row.acceptedBid,
    requester: formatPublicUser(row.requester.profile),
    provider: formatPublicUser(row.provider.profile),
  };
}

export async function getAgreementById(params: { agreementId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  const row = await prisma.jobAgreement.findUnique({
    where: { id: params.agreementId },
    select: AGREEMENT_SELECT,
  });

  if (
    !row ||
    row.assignmentRequest.deletedAt !== null ||
    row.assignmentRequest.status === AssignmentRequestStatus.DELETED ||
    !hasCollegeAccess(params.auth, row.collegeId) ||
    (row.requesterId !== params.auth.user.id && row.providerId !== params.auth.user.id)
  ) {
    throw new AppError(404, "AGREEMENT_NOT_FOUND", "Job agreement not found");
  }

  return serializeAgreement(row, params.auth.user.id);
}

export async function getMyAgreements(params: {
  auth: AuthContext;
  collegeId: string;
  query: MyAgreementsQuery;
}) {
  const prisma = getPrismaClient();
  const offset = (params.query.page - 1) * params.query.limit;

  const participantFilter: Prisma.JobAgreementWhereInput =
    params.query.role === "REQUESTER"
      ? { requesterId: params.auth.user.id }
      : params.query.role === "PROVIDER"
        ? { providerId: params.auth.user.id }
        : {
            OR: [{ requesterId: params.auth.user.id }, { providerId: params.auth.user.id }],
          };

  const where: Prisma.JobAgreementWhereInput = {
    collegeId: params.collegeId,
    status: JobAgreementStatus.ACTIVE,
    assignmentRequest: {
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    ...participantFilter,
  };

  const [total, rows] = await Promise.all([
    prisma.jobAgreement.count({ where }),
    prisma.jobAgreement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: AGREEMENT_SELECT,
    }),
  ]);

  return {
    agreements: rows.map((row) => serializeAgreement(row, params.auth.user.id)),
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}
