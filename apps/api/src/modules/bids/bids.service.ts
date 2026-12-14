import {
  AccountStatus,
  AssignmentRequestStatus,
  BidStatus,
  JobActivityType,
  JobAgreementStatus,
  JobStatus,
  NotificationType,
  Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { assertNotRestricted, hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { getAgreementById } from "../agreements/agreements.service.js";
import { ensureJobConversationInTx, postJobSystemMessage } from "../messaging/messaging.service.js";
import { assertCanSubmitBid } from "../monetisation/monetisation.service.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import { emitToAssignment } from "../../realtime/socket.js";
import type {
  BidSortOption,
  BiddingInsightsQuery,
  CreateBidInput,
  ListRequestBidsQuery,
  MyBidsQuery,
  UpdateBidInput,
} from "./bids.schemas.js";

const PUBLIC_USER_PROFILE_SELECT = {
  fullName: true,
  username: true,
  profileImageUrl: true,
  bio: true,
  course: true,
  branch: true,
  graduationYear: true,
} satisfies Prisma.ProfileSelect;

const BID_WITH_PROVIDER_SELECT = {
  id: true,
  assignmentRequestId: true,
  providerId: true,
  collegeId: true,
  proposedPricePaise: true,
  message: true,
  status: true,
  withdrawnAt: true,
  rejectedAt: true,
  acceptedAt: true,
  createdAt: true,
  updatedAt: true,
  provider: {
    select: {
      id: true,
      profile: {
        select: PUBLIC_USER_PROFILE_SELECT,
      },
    },
  },
} satisfies Prisma.BidSelect;

const MY_BID_SELECT = {
  ...BID_WITH_PROVIDER_SELECT,
  assignmentRequest: {
    select: {
      id: true,
      title: true,
      category: true,
      budgetPaise: true,
      isBudgetFlexible: true,
      deadline: true,
      status: true,
      selectedProviderId: true,
      awardedAt: true,
      collegeId: true,
      college: {
        select: {
          id: true,
          name: true,
          slug: true,
          shortName: true,
        },
      },
      requester: {
        select: {
          profile: {
            select: PUBLIC_USER_PROFILE_SELECT,
          },
        },
      },
    },
  },
  agreement: {
    select: {
      id: true,
      agreedPricePaise: true,
      agreedDeadline: true,
      status: true,
      createdAt: true,
    },
  },
} satisfies Prisma.BidSelect;

type BidRow = Prisma.BidGetPayload<{ select: typeof BID_WITH_PROVIDER_SELECT }>;
type MyBidRow = Prisma.BidGetPayload<{ select: typeof MY_BID_SELECT }>;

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

export function serializeBid(row: BidRow, currentUserId: string) {
  return {
    id: row.id,
    assignmentRequestId: row.assignmentRequestId,
    providerId: row.providerId,
    collegeId: row.collegeId,
    proposedPricePaise: row.proposedPricePaise,
    message: row.message,
    status: row.status,
    withdrawnAt: row.withdrawnAt,
    rejectedAt: row.rejectedAt,
    acceptedAt: row.acceptedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isOwner: row.providerId === currentUserId,
    provider: formatPublicUser(row.provider.profile),
  };
}

function serializeMyBid(row: MyBidRow, currentUserId: string) {
  return {
    ...serializeBid(row, currentUserId),
    assignmentRequest: {
      id: row.assignmentRequest.id,
      title: row.assignmentRequest.title,
      category: row.assignmentRequest.category,
      budgetPaise: row.assignmentRequest.budgetPaise,
      isBudgetFlexible: row.assignmentRequest.isBudgetFlexible,
      deadline: row.assignmentRequest.deadline,
      status: row.assignmentRequest.status,
      awardedAt: row.assignmentRequest.awardedAt,
      collegeId: row.assignmentRequest.collegeId,
      college: row.assignmentRequest.college,
      requester: formatPublicUser(row.assignmentRequest.requester.profile),
    },
    agreement: row.status === BidStatus.ACCEPTED && row.agreement ? row.agreement : null,
  };
}

function isUniqueConstraintError(error: unknown, indexNames: string[]): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const message = error.message;
    const target = JSON.stringify(error.meta ?? {});
    return indexNames.some((name) => message.includes(name) || target.includes(name));
  }
  return false;
}

function getBidOrderBy(sort: BidSortOption): Prisma.BidOrderByWithRelationInput[] {
  switch (sort) {
    case "price_asc":
      return [{ proposedPricePaise: "asc" }, { createdAt: "asc" }];
    case "price_desc":
      return [{ proposedPricePaise: "desc" }, { createdAt: "asc" }];
    case "oldest":
      return [{ createdAt: "asc" }];
    case "newest":
    default:
      return [{ createdAt: "desc" }];
  }
}

export async function createBidForRequest(params: {
  requestId: string;
  auth: AuthContext;
  input: CreateBidInput;
}) {
  assertNotRestricted(params.auth, "submit bids");
  const prisma = getPrismaClient();

  try {
    const created = await prisma.$transaction(async (tx) => {
      await assertCanSubmitBid(tx, params.auth.user.id);

      const request = await tx.assignmentRequest.findFirst({
        where: {
          id: params.requestId,
          deletedAt: null,
          status: { not: AssignmentRequestStatus.DELETED },
        },
        select: {
          id: true,
          title: true,
          requesterId: true,
          collegeId: true,
          status: true,
        },
      });

      if (!request || !hasCollegeAccess(params.auth, request.collegeId)) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
      }

      if (request.requesterId === params.auth.user.id) {
        throw new AppError(
          403,
          "CANNOT_BID_OWN_REQUEST",
          "You cannot submit a bid on your own assignment request",
        );
      }

      const block = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: request.requesterId, blockedUserId: params.auth.user.id },
            { blockerId: params.auth.user.id, blockedUserId: request.requesterId },
          ],
        },
        select: { id: true },
      });
      if (block) {
        throw new AppError(
          403,
          "USER_BLOCKED",
          "Cannot submit a bid because one participant has blocked the other",
        );
      }

      if (request.status === AssignmentRequestStatus.AWARDED) {
        throw new AppError(
          409,
          "REQUEST_ALREADY_AWARDED",
          "This assignment request has already been awarded to a provider",
        );
      }

      if (request.status !== AssignmentRequestStatus.OPEN) {
        throw new AppError(
          409,
          "REQUEST_NOT_OPEN",
          "Bids can only be submitted on open assignment requests",
        );
      }

      const existingBlockingBid = await tx.bid.findFirst({
        where: {
          assignmentRequestId: request.id,
          providerId: params.auth.user.id,
          status: { in: [BidStatus.PENDING, BidStatus.ACCEPTED, BidStatus.REJECTED] },
        },
        select: { id: true, status: true },
      });

      if (existingBlockingBid) {
        if (existingBlockingBid.status === BidStatus.REJECTED) {
          throw new AppError(
            409,
            "BID_ALREADY_REJECTED",
            "Your previous proposal for this request was rejected",
          );
        }
        throw new AppError(
          409,
          "DUPLICATE_BID",
          "You already have an active bid on this assignment request",
        );
      }

      const createdBid = await tx.bid.create({
        data: {
          assignmentRequestId: request.id,
          providerId: params.auth.user.id,
          collegeId: request.collegeId,
          proposedPricePaise: params.input.proposedPricePaise,
          message: params.input.message,
          status: BidStatus.PENDING,
        },
        select: BID_WITH_PROVIDER_SELECT,
      });

      return { createdBid, request };
    });

    const providerName = params.auth.profile?.fullName ?? "A student";
    const priceInr = (created.createdBid.proposedPricePaise / 100).toLocaleString("en-IN");
    await createAndDispatchNotification({
      userId: created.request.requesterId,
      type: NotificationType.BID_RECEIVED,
      title: "New proposal received",
      body: `${providerName} proposed ₹${priceInr} for "${created.request.title}".`,
      actionUrl: `/assignments/${created.request.id}`,
      entityType: "ASSIGNMENT_REQUEST",
      entityId: created.request.id,
      email: {
        subject: `New ₹${priceInr} proposal on "${created.request.title}"`,
        heading: "You received a new bid on CampusOS",
        body: `${providerName} submitted a proposal of ₹${priceInr} on "${created.request.title}". Review their profile and proposal in CampusOS.`,
        ctaLabel: "Review proposals",
        actionPath: `/assignments/${created.request.id}`,
      },
    }).catch(() => undefined);

    emitToAssignment(created.request.id, "bidding:updated", {
      requestId: created.request.id,
      event: "bid_created",
    });

    return serializeBid(created.createdBid, params.auth.user.id);
  } catch (error) {
    if (
      isUniqueConstraintError(error, [
        "bids_one_active_bid_per_provider_request_key",
        "assignmentRequestId",
      ])
    ) {
      throw new AppError(
        409,
        "DUPLICATE_BID",
        "You already have an active bid on this assignment request",
      );
    }
    throw error;
  }
}

async function computeBidMarketInsights(
  prisma: ReturnType<typeof getPrismaClient>,
  request: {
    id: string;
    budgetPaise: number;
    originalBudgetPaise: number | null;
  },
) {
  const agg = await prisma.bid.aggregate({
    where: {
      assignmentRequestId: request.id,
      status: BidStatus.PENDING,
    },
    _min: { proposedPricePaise: true },
    _max: { proposedPricePaise: true },
    _avg: { proposedPricePaise: true },
    _count: { _all: true },
  });

  return {
    originalBudgetPaise: request.originalBudgetPaise ?? request.budgetPaise,
    currentBudgetPaise: request.budgetPaise,
    lowestBidPaise: agg._min.proposedPricePaise ?? null,
    highestBidPaise: agg._max.proposedPricePaise ?? null,
    averageBidPaise:
      agg._avg.proposedPricePaise !== null ? Math.round(agg._avg.proposedPricePaise) : null,
    activeBidCount: agg._count._all,
  };
}

export async function listBidsForRequest(params: {
  requestId: string;
  auth: AuthContext;
  query: ListRequestBidsQuery;
}) {
  const prisma = getPrismaClient();

  const request = await prisma.assignmentRequest.findFirst({
    where: {
      id: params.requestId,
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    select: {
      id: true,
      requesterId: true,
      collegeId: true,
      status: true,
      budgetPaise: true,
      originalBudgetPaise: true,
    },
  });

  if (!request || !hasCollegeAccess(params.auth, request.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  if (request.requesterId !== params.auth.user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the assignment request owner can view all submitted proposals",
    );
  }

  const offset = (params.query.page - 1) * params.query.limit;
  const where: Prisma.BidWhereInput = {
    assignmentRequestId: request.id,
    status:
      params.query.status === "ALL"
        ? { in: [BidStatus.PENDING, BidStatus.ACCEPTED, BidStatus.REJECTED] }
        : params.query.status,
  };

  const [total, rows, groupedCounts, insights] = await Promise.all([
    prisma.bid.count({ where }),
    prisma.bid.findMany({
      where,
      orderBy: getBidOrderBy(params.query.sort),
      skip: offset,
      take: params.query.limit,
      select: BID_WITH_PROVIDER_SELECT,
    }),
    prisma.bid.groupBy({
      by: ["status"],
      where: { assignmentRequestId: request.id },
      _count: { _all: true },
    }),
    computeBidMarketInsights(prisma, request),
  ]);

  const counts = {
    pendingCount: 0,
    acceptedCount: 0,
    rejectedCount: 0,
    withdrawnCount: 0,
  };
  for (const row of groupedCounts) {
    if (row.status === BidStatus.PENDING) counts.pendingCount = row._count._all;
    if (row.status === BidStatus.ACCEPTED) counts.acceptedCount = row._count._all;
    if (row.status === BidStatus.REJECTED) counts.rejectedCount = row._count._all;
    if (row.status === BidStatus.WITHDRAWN) counts.withdrawnCount = row._count._all;
  }

  return {
    bids: rows.map((row) => serializeBid(row, params.auth.user.id)),
    summary: {
      ...counts,
      activeProposalCount: counts.pendingCount + counts.acceptedCount + counts.rejectedCount,
      totalReceivedEver:
        counts.pendingCount + counts.acceptedCount + counts.rejectedCount + counts.withdrawnCount,
    },
    insights,
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getRequestBidsInsights(params: { requestId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  const request = await prisma.assignmentRequest.findFirst({
    where: {
      id: params.requestId,
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    select: {
      id: true,
      requesterId: true,
      collegeId: true,
      budgetPaise: true,
      originalBudgetPaise: true,
    },
  });

  if (!request || !hasCollegeAccess(params.auth, request.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  if (request.requesterId !== params.auth.user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the assignment request owner can view bid market insights",
    );
  }

  const insights = await computeBidMarketInsights(prisma, request);
  return { insights };
}

export async function getPublicBiddingInsights(params: {
  requestId: string;
  auth: AuthContext;
  query: BiddingInsightsQuery;
}) {
  const prisma = getPrismaClient();

  const request = await prisma.assignmentRequest.findFirst({
    where: {
      id: params.requestId,
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    select: {
      id: true,
      requesterId: true,
      collegeId: true,
      status: true,
      budgetPaise: true,
      originalBudgetPaise: true,
    },
  });

  if (!request || !hasCollegeAccess(params.auth, request.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  const isOwner = request.requesterId === params.auth.user.id;

  const [pendingRows, myLatestBid, acceptedRow] = await Promise.all([
    prisma.bid.findMany({
      where: {
        assignmentRequestId: request.id,
        status: BidStatus.PENDING,
      },
      orderBy: getBidOrderBy(params.query.sort),
      select: {
        id: true,
        providerId: true,
        proposedPricePaise: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    isOwner
      ? Promise.resolve(null)
      : prisma.bid.findFirst({
          where: {
            assignmentRequestId: request.id,
            providerId: params.auth.user.id,
          },
          orderBy: [{ createdAt: "desc" }],
          select: {
            id: true,
            proposedPricePaise: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
    request.status === AssignmentRequestStatus.AWARDED
      ? prisma.bid.findFirst({
          where: {
            assignmentRequestId: request.id,
            status: BidStatus.ACCEPTED,
          },
          select: {
            id: true,
            providerId: true,
            proposedPricePaise: true,
            acceptedAt: true,
            createdAt: true,
          },
        })
      : Promise.resolve(null),
  ]);

  let minBid: number | null = null;
  let maxBid: number | null = null;
  let sumBid = 0;
  for (const row of pendingRows) {
    if (minBid === null || row.proposedPricePaise < minBid) minBid = row.proposedPricePaise;
    if (maxBid === null || row.proposedPricePaise > maxBid) maxBid = row.proposedPricePaise;
    sumBid += row.proposedPricePaise;
  }

  const stats = {
    originalBudgetPaise: request.originalBudgetPaise ?? request.budgetPaise,
    currentBudgetPaise: request.budgetPaise,
    lowestBidPaise: minBid,
    highestBidPaise: maxBid,
    averageBidPaise: pendingRows.length > 0 ? Math.round(sumBid / pendingRows.length) : null,
    activeBidCount: pendingRows.length,
  };

  const priceSortedActive = [...pendingRows].sort(
    (a, b) =>
      a.proposedPricePaise - b.proposedPricePaise || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const myActiveIndex = priceSortedActive.findIndex(
    (row) => row.providerId === params.auth.user.id,
  );
  const myActiveRow = myActiveIndex >= 0 ? priceSortedActive[myActiveIndex]! : null;

  const acceptedBid = acceptedRow
    ? {
        id: acceptedRow.id,
        proposedPricePaise: acceptedRow.proposedPricePaise,
        acceptedAt: acceptedRow.acceptedAt,
        createdAt: acceptedRow.createdAt,
        isOwnBid: acceptedRow.providerId === params.auth.user.id,
      }
    : null;

  return {
    requestId: request.id,
    requestStatus: request.status,
    isOwner,
    stats,
    acceptedBid,
    myBid: myLatestBid,
    myPosition: myActiveRow
      ? {
          bidId: myActiveRow.id,
          proposedPricePaise: myActiveRow.proposedPricePaise,
          rank: myActiveIndex + 1,
          totalActiveBids: stats.activeBidCount,
          differenceFromLowestPaise:
            stats.lowestBidPaise !== null
              ? myActiveRow.proposedPricePaise - stats.lowestBidPaise
              : 0,
          differenceFromOriginalBudgetPaise:
            myActiveRow.proposedPricePaise - stats.originalBudgetPaise,
          differenceFromCurrentBudgetPaise:
            myActiveRow.proposedPricePaise - stats.currentBudgetPaise,
        }
      : null,
    bids: pendingRows.map((row) => ({
      id: row.id,
      proposedPricePaise: row.proposedPricePaise,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      isOwnBid: row.providerId === params.auth.user.id,
      isLowestBid: stats.lowestBidPaise !== null && row.proposedPricePaise === stats.lowestBidPaise,
    })),
  };
}

export async function getMySubmittedBids(params: {
  auth: AuthContext;
  collegeId: string;
  query: MyBidsQuery;
}) {
  const prisma = getPrismaClient();
  const offset = (params.query.page - 1) * params.query.limit;

  const where: Prisma.BidWhereInput = {
    providerId: params.auth.user.id,
    collegeId: params.collegeId,
    ...(params.query.status !== "ALL" ? { status: params.query.status } : {}),
    assignmentRequest: {
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
  };

  const [total, rows] = await Promise.all([
    prisma.bid.count({ where }),
    prisma.bid.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: MY_BID_SELECT,
    }),
  ]);

  return {
    bids: rows.map((row) => serializeMyBid(row, params.auth.user.id)),
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function updateBid(params: {
  bidId: string;
  auth: AuthContext;
  input: UpdateBidInput;
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.bid.findUnique({
    where: { id: params.bidId },
    include: {
      assignmentRequest: {
        select: {
          id: true,
          status: true,
          deletedAt: true,
          collegeId: true,
        },
      },
    },
  });

  if (
    !existing ||
    !hasCollegeAccess(params.auth, existing.collegeId) ||
    existing.assignmentRequest.deletedAt ||
    existing.assignmentRequest.status === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(404, "BID_NOT_FOUND", "Bid not found");
  }

  if (existing.providerId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the bid owner can edit this proposal");
  }

  if (existing.status !== BidStatus.PENDING) {
    throw new AppError(
      409,
      "BID_NOT_EDITABLE",
      `Only pending bids can be edited (current status: ${existing.status.toLowerCase()})`,
    );
  }

  if (existing.assignmentRequest.status !== AssignmentRequestStatus.OPEN) {
    throw new AppError(
      409,
      "REQUEST_NOT_OPEN",
      "Bids can no longer be edited because the request is not open",
    );
  }

  const updated = await prisma.bid.update({
    where: { id: existing.id },
    data: {
      ...(params.input.proposedPricePaise !== undefined
        ? { proposedPricePaise: params.input.proposedPricePaise }
        : {}),
      ...(params.input.message !== undefined ? { message: params.input.message } : {}),
    },
    select: BID_WITH_PROVIDER_SELECT,
  });

  emitToAssignment(existing.assignmentRequest.id, "bidding:updated", {
    requestId: existing.assignmentRequest.id,
    event: "bid_updated",
  });

  return serializeBid(updated, params.auth.user.id);
}

export async function withdrawBid(params: { bidId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  const existing = await prisma.bid.findUnique({
    where: { id: params.bidId },
    include: {
      assignmentRequest: {
        select: {
          id: true,
          status: true,
          deletedAt: true,
          collegeId: true,
        },
      },
    },
  });

  if (
    !existing ||
    !hasCollegeAccess(params.auth, existing.collegeId) ||
    existing.assignmentRequest.deletedAt ||
    existing.assignmentRequest.status === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(404, "BID_NOT_FOUND", "Bid not found");
  }

  if (existing.providerId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the bid owner can withdraw this proposal");
  }

  if (existing.status !== BidStatus.PENDING) {
    throw new AppError(
      409,
      "BID_NOT_WITHDRAWABLE",
      `Only pending bids can be withdrawn (current status: ${existing.status.toLowerCase()})`,
    );
  }

  const now = new Date();
  const result = await prisma.bid.updateMany({
    where: { id: existing.id, status: BidStatus.PENDING },
    data: {
      status: BidStatus.WITHDRAWN,
      withdrawnAt: now,
    },
  });

  if (result.count !== 1) {
    throw new AppError(
      409,
      "BID_STATE_CONFLICT",
      "This bid is no longer pending and could not be withdrawn",
    );
  }

  const refreshed = await prisma.bid.findUniqueOrThrow({
    where: { id: existing.id },
    select: BID_WITH_PROVIDER_SELECT,
  });

  emitToAssignment(existing.assignmentRequest.id, "bidding:updated", {
    requestId: existing.assignmentRequest.id,
    event: "bid_withdrawn",
  });

  return serializeBid(refreshed, params.auth.user.id);
}

export async function rejectBid(params: { bidId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  const existing = await prisma.bid.findUnique({
    where: { id: params.bidId },
    include: {
      assignmentRequest: {
        select: {
          id: true,
          title: true,
          requesterId: true,
          collegeId: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !existing ||
    !hasCollegeAccess(params.auth, existing.assignmentRequest.collegeId) ||
    existing.assignmentRequest.deletedAt ||
    existing.assignmentRequest.status === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(404, "BID_NOT_FOUND", "Bid not found");
  }

  if (existing.assignmentRequest.requesterId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the assignment request owner can reject proposals");
  }

  if (existing.assignmentRequest.status !== AssignmentRequestStatus.OPEN) {
    throw new AppError(
      409,
      "REQUEST_NOT_OPEN",
      "Proposals can only be rejected while the request is open",
    );
  }

  if (existing.status === BidStatus.WITHDRAWN) {
    throw new AppError(409, "BID_WITHDRAWN", "Withdrawn bids cannot be rejected");
  }

  if (existing.status !== BidStatus.PENDING) {
    throw new AppError(
      409,
      "BID_NOT_PENDING",
      `Only pending bids can be rejected (current status: ${existing.status.toLowerCase()})`,
    );
  }

  const now = new Date();
  const result = await prisma.bid.updateMany({
    where: { id: existing.id, status: BidStatus.PENDING },
    data: {
      status: BidStatus.REJECTED,
      rejectedAt: now,
    },
  });

  if (result.count !== 1) {
    throw new AppError(
      409,
      "BID_STATE_CONFLICT",
      "This bid is no longer pending and could not be rejected",
    );
  }

  const refreshed = await prisma.bid.findUniqueOrThrow({
    where: { id: existing.id },
    select: BID_WITH_PROVIDER_SELECT,
  });

  await createAndDispatchNotification({
    userId: existing.providerId,
    type: NotificationType.BID_REJECTED,
    title: "Proposal declined",
    body: `Your proposal for "${existing.assignmentRequest.title}" was declined by the requester.`,
    actionUrl: `/assignments/${existing.assignmentRequest.id}`,
    entityType: "BID",
    entityId: existing.id,
  }).catch(() => undefined);

  emitToAssignment(existing.assignmentRequest.id, "bidding:updated", {
    requestId: existing.assignmentRequest.id,
    event: "bid_rejected",
  });

  return serializeBid(refreshed, params.auth.user.id);
}

/**
 * Atomically accept one pending bid on an OPEN assignment request, reject all other
 * pending bids on that request, mark the request AWARDED with selectedProviderId, and
 * create the snapshot JobAgreement.
 *
 * Concurrency guarantee:
 * 1. Acquires an exclusive row lock (`SELECT ... FOR UPDATE`) on `assignment_requests`
 *    so concurrent accept attempts against different bids for the same request serialize.
 * 2. Locks the target `bids` row (`FOR UPDATE`) and verifies all invariants inside the TX.
 * 3. Uses conditional `updateMany` guards (`status = PENDING`, `status = OPEN`).
 * 4. Backed by PostgreSQL partial unique index `bids_one_accepted_bid_per_request_key`
 *    and unique constraints `job_agreements_assignmentRequestId_key` / `acceptedBidId_key`.
 */
export async function acceptBid(params: { bidId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  try {
    const { acceptedBidId, agreementId, requestId, rejectedPendingBids } =
      await prisma.$transaction(
        async (tx) => {
          const initialBid = await tx.bid.findUnique({
            where: { id: params.bidId },
            select: { id: true, assignmentRequestId: true },
          });

          if (!initialBid) {
            throw new AppError(404, "BID_NOT_FOUND", "Bid not found");
          }

          const lockedRequests = await tx.$queryRaw<
            Array<{
              id: string;
              status: AssignmentRequestStatus;
              requesterId: string;
              collegeId: string;
              deadline: Date;
              description: string;
              additionalInstructions: string | null;
              deletedAt: Date | null;
            }>
          >`
        SELECT "id", "status", "requesterId", "collegeId", "deadline", "description", "additionalInstructions", "deletedAt"
        FROM "assignment_requests"
        WHERE "id" = ${initialBid.assignmentRequestId}
        FOR UPDATE
      `;

          const reqRow = lockedRequests[0];
          if (
            !reqRow ||
            reqRow.deletedAt !== null ||
            reqRow.status === AssignmentRequestStatus.DELETED ||
            !hasCollegeAccess(params.auth, reqRow.collegeId)
          ) {
            throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
          }

          if (reqRow.requesterId !== params.auth.user.id) {
            throw new AppError(
              403,
              "FORBIDDEN",
              "Only the assignment request owner can accept a proposal",
            );
          }

          if (reqRow.status === AssignmentRequestStatus.AWARDED) {
            throw new AppError(
              409,
              "REQUEST_ALREADY_AWARDED",
              "This assignment request has already been awarded to another provider",
            );
          }

          if (reqRow.status !== AssignmentRequestStatus.OPEN) {
            throw new AppError(
              409,
              "REQUEST_NOT_OPEN",
              "Only open assignment requests can accept bids",
            );
          }

          const lockedBids = await tx.$queryRaw<
            Array<{
              id: string;
              assignmentRequestId: string;
              providerId: string;
              collegeId: string;
              proposedPricePaise: number;
              status: BidStatus;
            }>
          >`
        SELECT "id", "assignmentRequestId", "providerId", "collegeId", "proposedPricePaise", "status"
        FROM "bids"
        WHERE "id" = ${params.bidId}
        FOR UPDATE
      `;

          const bidRow = lockedBids[0];
          if (
            !bidRow ||
            bidRow.assignmentRequestId !== reqRow.id ||
            bidRow.collegeId !== reqRow.collegeId
          ) {
            throw new AppError(
              404,
              "BID_NOT_FOUND",
              "Bid does not belong to this assignment request",
            );
          }

          if (bidRow.status === BidStatus.WITHDRAWN) {
            throw new AppError(409, "BID_WITHDRAWN", "Withdrawn bids cannot be accepted");
          }

          if (bidRow.status !== BidStatus.PENDING) {
            throw new AppError(409, "BID_NOT_PENDING", "Only pending bids can be accepted");
          }

          if (bidRow.providerId === reqRow.requesterId) {
            throw new AppError(
              400,
              "INVALID_PROVIDER",
              "Requester cannot be the selected provider",
            );
          }

          const providerUser = await tx.user.findUnique({
            where: { id: bidRow.providerId },
            select: {
              accountStatus: true,
              emailVerifiedAt: true,
              memberships: {
                where: { collegeId: reqRow.collegeId },
                select: { id: true },
              },
            },
          });

          if (
            !providerUser ||
            providerUser.accountStatus !== AccountStatus.ACTIVE ||
            !providerUser.emailVerifiedAt ||
            providerUser.memberships.length === 0
          ) {
            throw new AppError(
              409,
              "PROVIDER_NOT_ELIGIBLE",
              "The provider who submitted this bid is no longer eligible",
            );
          }

          const now = new Date();

          const acceptedUpdate = await tx.bid.updateMany({
            where: {
              id: bidRow.id,
              assignmentRequestId: reqRow.id,
              status: BidStatus.PENDING,
            },
            data: {
              status: BidStatus.ACCEPTED,
              acceptedAt: now,
            },
          });

          if (acceptedUpdate.count !== 1) {
            throw new AppError(409, "BID_STATE_CONFLICT", "Bid could not be accepted concurrently");
          }

          const rejectedPendingBids = await tx.bid.findMany({
            where: {
              assignmentRequestId: reqRow.id,
              id: { not: bidRow.id },
              status: BidStatus.PENDING,
            },
            select: {
              id: true,
              providerId: true,
            },
          });

          await tx.bid.updateMany({
            where: {
              assignmentRequestId: reqRow.id,
              id: { not: bidRow.id },
              status: BidStatus.PENDING,
            },
            data: {
              status: BidStatus.REJECTED,
              rejectedAt: now,
            },
          });

          const requestUpdate = await tx.assignmentRequest.updateMany({
            where: {
              id: reqRow.id,
              status: AssignmentRequestStatus.OPEN,
              deletedAt: null,
            },
            data: {
              status: AssignmentRequestStatus.AWARDED,
              selectedProviderId: bidRow.providerId,
              awardedAt: now,
            },
          });

          if (requestUpdate.count !== 1) {
            throw new AppError(
              409,
              "REQUEST_ALREADY_AWARDED",
              "This assignment request has already been awarded",
            );
          }

          const agreement = await tx.jobAgreement.create({
            data: {
              assignmentRequestId: reqRow.id,
              acceptedBidId: bidRow.id,
              requesterId: reqRow.requesterId,
              providerId: bidRow.providerId,
              collegeId: reqRow.collegeId,
              agreedPricePaise: bidRow.proposedPricePaise,
              agreedDeadline: reqRow.deadline,
              requirementsSnapshot: reqRow.description,
              additionalConditions: reqRow.additionalInstructions,
              status: JobAgreementStatus.ACTIVE,
              jobStatus: JobStatus.AWARDED,
              lastActivityAt: now,
            },
            select: { id: true },
          });

          await tx.jobActivity.create({
            data: {
              jobId: agreement.id,
              actorId: reqRow.requesterId,
              type: JobActivityType.JOB_AWARDED,
              message: "Provider selected and job agreement created",
              metadata: {
                acceptedBidId: bidRow.id,
                providerId: bidRow.providerId,
                agreedPricePaise: bidRow.proposedPricePaise,
              },
            },
          });

          await ensureJobConversationInTx(tx, {
            jobId: agreement.id,
            collegeId: reqRow.collegeId,
            requesterId: reqRow.requesterId,
            providerId: bidRow.providerId,
          });

          return {
            acceptedBidId: bidRow.id,
            agreementId: agreement.id,
            requestId: reqRow.id,
            collegeId: reqRow.collegeId,
            requesterId: reqRow.requesterId,
            providerId: bidRow.providerId,
            rejectedPendingBids,
          };
        },
        { timeout: 20_000 },
      );

    const acceptedBid = await prisma.bid.findUniqueOrThrow({
      where: { id: acceptedBidId },
      select: BID_WITH_PROVIDER_SELECT,
    });
    const agreement = await getAgreementById({ agreementId, auth: params.auth });

    await postJobSystemMessage({
      jobId: agreement.id,
      collegeId: agreement.collegeId,
      requesterId: agreement.requesterId,
      providerId: agreement.providerId,
      body: `Proposal accepted for "${agreement.assignmentRequest.title}". Use this job chat to coordinate milestones and deliverables.`,
      metadata: {
        event: JobActivityType.JOB_AWARDED,
        jobId: agreement.id,
      },
    }).catch(() => undefined);

    await createAndDispatchNotification({
      userId: agreement.providerId,
      type: NotificationType.BID_ACCEPTED,
      title: "Proposal accepted!",
      body: `Your proposal for "${agreement.assignmentRequest.title}" was accepted.`,
      actionUrl: `/jobs/${agreement.id}`,
      entityType: "JOB",
      entityId: agreement.id,
      email: {
        subject: `Proposal accepted: "${agreement.assignmentRequest.title}"`,
        heading: "Congratulations — your proposal was accepted",
        body: `Your bid on "${agreement.assignmentRequest.title}" has been accepted. Open the job workspace or job chat to start working.`,
        ctaLabel: "Open Job Workspace",
        actionPath: `/jobs/${agreement.id}`,
      },
    }).catch(() => undefined);

    for (const rejected of rejectedPendingBids) {
      await createAndDispatchNotification({
        userId: rejected.providerId,
        type: NotificationType.BID_REJECTED,
        title: "Proposal not selected",
        body: `Another student was selected for "${agreement.assignmentRequest.title}".`,
        actionUrl: `/assignments/${agreement.assignmentRequest.id}`,
        entityType: "BID",
        entityId: rejected.id,
      }).catch(() => undefined);
    }

    emitToAssignment(requestId, "bidding:updated", {
      requestId,
      event: "bid_accepted",
    });

    return {
      bid: serializeBid(acceptedBid, params.auth.user.id),
      agreement,
      requestId,
    };
  } catch (error) {
    if (
      isUniqueConstraintError(error, [
        "bids_one_accepted_bid_per_request_key",
        "job_agreements_assignmentRequestId_key",
        "job_agreements_acceptedBidId_key",
        "assignmentRequestId",
        "acceptedBidId",
      ])
    ) {
      throw new AppError(
        409,
        "REQUEST_ALREADY_AWARDED",
        "This assignment request has already been awarded to a provider",
      );
    }
    throw error;
  }
}
