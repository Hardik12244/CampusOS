import crypto from "node:crypto";
import {
  AssignmentRequestStatus,
  BidStatus,
  NotificationType,
  type Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { validateAttachmentBuffer } from "../../services/storage/imageValidation.js";
import {
  deleteStoredObject,
  readStoredObject,
  uploadAssignmentAttachmentObject,
  type UploadedAttachmentMetadata,
} from "../../services/storage/storage.service.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import { assertCanPostAssignment } from "../monetisation/monetisation.service.js";
import { emitToAssignment } from "../../realtime/socket.js";
import type {
  AssignmentSortOption,
  BrowseAssignmentsQuery,
  CreateAssignmentInput,
  MyAssignmentsQuery,
  UpdateAssignmentBudgetInput,
  UpdateAssignmentInput,
} from "./assignments.schemas.js";

const ASSIGNMENT_REQUEST_SELECT = {
  id: true,
  title: true,
  description: true,
  additionalInstructions: true,
  category: true,
  budgetPaise: true,
  originalBudgetPaise: true,
  isBudgetFlexible: true,
  deadline: true,
  status: true,
  requesterId: true,
  selectedProviderId: true,
  awardedAt: true,
  collegeId: true,
  createdAt: true,
  updatedAt: true,
  requester: {
    select: {
      id: true,
      profile: {
        select: {
          fullName: true,
          username: true,
          profileImageUrl: true,
          course: true,
          branch: true,
          graduationYear: true,
        },
      },
    },
  },
  selectedProvider: {
    select: {
      id: true,
      profile: {
        select: {
          fullName: true,
          username: true,
          profileImageUrl: true,
          course: true,
          branch: true,
          graduationYear: true,
        },
      },
    },
  },
  college: {
    select: {
      id: true,
      name: true,
      slug: true,
      shortName: true,
      city: true,
      state: true,
    },
  },
  attachments: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      originalFilename: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      bids: {
        where: {
          status: { not: BidStatus.WITHDRAWN },
        },
      },
    },
  },
  budgetHistory: {
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      previousBudgetPaise: true,
      newBudgetPaise: true,
      reason: true,
      createdAt: true,
    },
  },
  agreement: {
    select: {
      id: true,
      assignmentRequestId: true,
      acceptedBidId: true,
      requesterId: true,
      providerId: true,
      agreedPricePaise: true,
      agreedDeadline: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.AssignmentRequestSelect;

const ASSIGNMENT_CARD_SELECT = {
  id: true,
  title: true,
  description: true,
  category: true,
  budgetPaise: true,
  originalBudgetPaise: true,
  isBudgetFlexible: true,
  deadline: true,
  status: true,
  requesterId: true,
  selectedProviderId: true,
  awardedAt: true,
  collegeId: true,
  createdAt: true,
  updatedAt: true,
  requester: {
    select: {
      id: true,
      profile: {
        select: {
          fullName: true,
          username: true,
          profileImageUrl: true,
          course: true,
          branch: true,
          graduationYear: true,
        },
      },
    },
  },
  college: {
    select: {
      id: true,
      name: true,
      slug: true,
      shortName: true,
      city: true,
      state: true,
    },
  },
  _count: {
    select: {
      attachments: true,
      bids: {
        where: {
          status: { not: BidStatus.WITHDRAWN },
        },
      },
    },
  },
} satisfies Prisma.AssignmentRequestSelect;

type AssignmentRow = Prisma.AssignmentRequestGetPayload<{
  select: typeof ASSIGNMENT_REQUEST_SELECT;
}>;
type AssignmentCardRow = Prisma.AssignmentRequestGetPayload<{
  select: typeof ASSIGNMENT_CARD_SELECT;
}>;

export interface UploadedFileInput {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

function formatPublicStudentSummary(
  profile: {
    fullName: string;
    username: string;
    profileImageUrl: string | null;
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
        course: profile.course,
        branch: profile.branch,
        graduationYear: profile.graduationYear,
      }
    : {
        fullName: "CampusOS Student",
        username: "student",
        profileImageUrl: null,
        course: null,
        branch: null,
        graduationYear: null,
      };
}

function serializeAssignmentCard(row: AssignmentCardRow, currentUserId: string) {
  const isOwner = row.requesterId === currentUserId;
  const isSelectedProvider = row.selectedProviderId === currentUserId;
  const requester = formatPublicStudentSummary(row.requester.profile);

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    additionalInstructions: null,
    category: row.category,
    budgetPaise: row.budgetPaise,
    originalBudgetPaise: row.originalBudgetPaise ?? row.budgetPaise,
    isBudgetFlexible: row.isBudgetFlexible,
    budgetHistory: [],
    deadline: row.deadline,
    status: row.status,
    awardedAt: row.awardedAt,
    collegeId: row.collegeId,
    requesterId: row.requesterId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isOwner,
    isSelectedProvider,
    requester,
    selectedProvider: null,
    college: row.college,
    attachments: [],
    attachmentCount: row._count.attachments,
    proposalCount: row._count.bids,
    agreement: null,
  };
}

function serializeAssignmentRequest(row: AssignmentRow, currentUserId: string) {
  const isOwner = row.requesterId === currentUserId;
  const isSelectedProvider = row.selectedProviderId === currentUserId;
  const canSeePrivateAgreement = isOwner || isSelectedProvider;
  const requester = formatPublicStudentSummary(row.requester.profile);
  const selectedProvider = row.selectedProvider
    ? formatPublicStudentSummary(row.selectedProvider.profile)
    : null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    additionalInstructions: row.additionalInstructions,
    category: row.category,
    budgetPaise: row.budgetPaise,
    originalBudgetPaise: row.originalBudgetPaise ?? row.budgetPaise,
    isBudgetFlexible: row.isBudgetFlexible,
    budgetHistory: isOwner ? row.budgetHistory : [],
    deadline: row.deadline,
    status: row.status,
    awardedAt: row.awardedAt,
    collegeId: row.collegeId,
    requesterId: row.requesterId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isOwner,
    isSelectedProvider,
    requester,
    selectedProvider,
    college: row.college,
    attachments: row.attachments,
    attachmentCount: row.attachments.length,
    proposalCount: row._count.bids,
    agreement:
      canSeePrivateAgreement && row.agreement
        ? {
            ...row.agreement,
            requester,
            provider: selectedProvider ?? formatPublicStudentSummary(null),
          }
        : null,
  };
}

function getOrderBy(
  sort: AssignmentSortOption,
): Prisma.AssignmentRequestOrderByWithRelationInput[] {
  switch (sort) {
    case "oldest":
      return [{ createdAt: "asc" }];
    case "budget_asc":
      return [{ budgetPaise: "asc" }, { createdAt: "desc" }];
    case "budget_desc":
      return [{ budgetPaise: "desc" }, { createdAt: "desc" }];
    case "deadline_asc":
      return [{ deadline: "asc" }, { createdAt: "desc" }];
    case "newest":
    default:
      return [{ createdAt: "desc" }];
  }
}

function resolveDeadlineCutoff(query: BrowseAssignmentsQuery): Date | undefined {
  if (query.deadlineBefore) {
    return query.deadlineBefore;
  }

  const now = Date.now();
  switch (query.deadlineFilter) {
    case "24h":
      return new Date(now + 24 * 60 * 60 * 1000);
    case "7d":
      return new Date(now + 7 * 24 * 60 * 60 * 1000);
    case "30d":
      return new Date(now + 30 * 24 * 60 * 60 * 1000);
    case "all":
    default:
      return undefined;
  }
}

async function uploadValidatedFiles(
  requestId: string,
  files: UploadedFileInput[],
): Promise<UploadedAttachmentMetadata[]> {
  if (files.length > env.attachmentMaxCount) {
    throw new AppError(
      400,
      "TOO_MANY_FILES",
      `You can attach at most ${env.attachmentMaxCount} files per request`,
    );
  }

  // Validate all files up front before uploading anything to storage.
  for (const file of files) {
    validateAttachmentBuffer(file.buffer, file.mimetype);
  }

  const uploaded: UploadedAttachmentMetadata[] = [];
  try {
    for (const file of files) {
      const meta = await uploadAssignmentAttachmentObject({
        requestId,
        buffer: file.buffer,
        originalFilename: file.originalname,
        declaredMimeType: file.mimetype,
      });
      uploaded.push(meta);
    }
    return uploaded;
  } catch (error) {
    await Promise.all(uploaded.map((item) => deleteStoredObject(item.key).catch(() => undefined)));
    throw error;
  }
}

export async function createAssignmentRequest(params: {
  requesterId: string;
  collegeId: string;
  input: CreateAssignmentInput;
  files: UploadedFileInput[];
}) {
  const prisma = getPrismaClient();
  const requestId = `req_${crypto.randomBytes(12).toString("hex")}`;
  const uploadedAttachments = await uploadValidatedFiles(requestId, params.files);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const requester = await tx.user.findUnique({
        where: { id: params.requesterId },
        select: { restrictedUntil: true, restrictionReason: true },
      });
      if (requester?.restrictedUntil && requester.restrictedUntil.getTime() > Date.now()) {
        throw new AppError(
          403,
          "ACCOUNT_RESTRICTED",
          `Your account is temporarily restricted until ${requester.restrictedUntil.toISOString().slice(0, 10)} and cannot post assignment requests.`,
        );
      }

      await assertCanPostAssignment(tx, params.requesterId);

      return tx.assignmentRequest.create({
        data: {
          id: requestId,
          title: params.input.title,
          description: params.input.description,
          additionalInstructions: params.input.additionalInstructions ?? null,
          category: params.input.category,
          budgetPaise: params.input.budgetPaise,
          originalBudgetPaise: params.input.budgetPaise,
          isBudgetFlexible: params.input.isBudgetFlexible,
          deadline: params.input.deadline,
          status: AssignmentRequestStatus.OPEN,
          requesterId: params.requesterId,
          collegeId: params.collegeId,
          ...(uploadedAttachments.length > 0
            ? {
                attachments: {
                  create: uploadedAttachments.map((item) => ({
                    originalFilename: item.originalFilename,
                    storageKey: item.key,
                    mimeType: item.mimeType,
                    sizeBytes: item.sizeBytes,
                  })),
                },
              }
            : {}),
        },
        select: ASSIGNMENT_REQUEST_SELECT,
      });
    });

    return serializeAssignmentRequest(created, params.requesterId);
  } catch (error) {
    await Promise.all(
      uploadedAttachments.map((item) => deleteStoredObject(item.key).catch(() => undefined)),
    );
    throw error;
  }
}

export async function browseAssignmentRequests(params: {
  collegeId: string;
  currentUserId: string;
  query: BrowseAssignmentsQuery;
}) {
  const prisma = getPrismaClient();
  const { query } = params;
  const offset = (query.page - 1) * query.limit;
  const deadlineCutoff = resolveDeadlineCutoff(query);
  const search = query.q?.trim();

  const where: Prisma.AssignmentRequestWhereInput = {
    collegeId: params.collegeId,
    deletedAt: null,
    status: query.status,
    ...(query.category ? { category: query.category } : {}),
    ...(query.minBudgetPaise !== undefined || query.maxBudgetPaise !== undefined
      ? {
          budgetPaise: {
            ...(query.minBudgetPaise !== undefined ? { gte: query.minBudgetPaise } : {}),
            ...(query.maxBudgetPaise !== undefined ? { lte: query.maxBudgetPaise } : {}),
          },
        }
      : {}),
    ...(deadlineCutoff
      ? {
          deadline: {
            lte: deadlineCutoff,
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { additionalInstructions: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.assignmentRequest.count({ where }),
    prisma.assignmentRequest.findMany({
      where,
      orderBy: getOrderBy(query.sort),
      skip: offset,
      take: query.limit,
      select: ASSIGNMENT_CARD_SELECT,
    }),
  ]);

  return {
    requests: rows.map((row) => serializeAssignmentCard(row, params.currentUserId)),
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getMyAssignmentRequests(params: {
  requesterId: string;
  collegeId: string;
  query: MyAssignmentsQuery;
}) {
  const prisma = getPrismaClient();
  const { query } = params;
  const offset = (query.page - 1) * query.limit;

  const where: Prisma.AssignmentRequestWhereInput = {
    requesterId: params.requesterId,
    collegeId: params.collegeId,
    deletedAt: null,
    status:
      query.status === "ALL"
        ? {
            in: [
              AssignmentRequestStatus.OPEN,
              AssignmentRequestStatus.AWARDED,
              AssignmentRequestStatus.CLOSED,
              AssignmentRequestStatus.CANCELLED,
            ],
          }
        : query.status,
  };

  const [total, rows] = await Promise.all([
    prisma.assignmentRequest.count({ where }),
    prisma.assignmentRequest.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: offset,
      take: query.limit,
      select: ASSIGNMENT_REQUEST_SELECT,
    }),
  ]);

  const requestIds = rows.map((row) => row.id);
  const activeBidsByRequest = new Map<string, number[]>();
  const unreadNotifByRequest = new Map<string, number>();

  if (requestIds.length > 0) {
    const [activeBidRows, unreadRows] = await Promise.all([
      prisma.bid.findMany({
        where: {
          assignmentRequestId: { in: requestIds },
          status: BidStatus.PENDING,
        },
        select: {
          assignmentRequestId: true,
          proposedPricePaise: true,
        },
      }),
      prisma.notification.groupBy({
        by: ["entityId"],
        where: {
          userId: params.requesterId,
          type: NotificationType.BID_RECEIVED,
          isRead: false,
          entityId: { in: requestIds },
        },
        _count: { _all: true },
      }),
    ]);
    for (const bid of activeBidRows) {
      const list = activeBidsByRequest.get(bid.assignmentRequestId) ?? [];
      list.push(bid.proposedPricePaise);
      activeBidsByRequest.set(bid.assignmentRequestId, list);
    }
    for (const notif of unreadRows) {
      if (notif.entityId) {
        unreadNotifByRequest.set(notif.entityId, notif._count._all);
      }
    }
  }

  return {
    requests: rows.map((row) => {
      const serialized = serializeAssignmentRequest(row, params.requesterId);
      const activePrices = activeBidsByRequest.get(row.id) ?? [];
      const activeBidCount = activePrices.length;
      const sum = activePrices.reduce((acc, price) => acc + price, 0);

      return {
        ...serialized,
        pendingProposalCount: activeBidCount,
        unreadBidNotificationCount: unreadNotifByRequest.get(row.id) ?? 0,
        bidInsights: {
          originalBudgetPaise: serialized.originalBudgetPaise,
          currentBudgetPaise: serialized.budgetPaise,
          lowestBidPaise: activeBidCount > 0 ? Math.min(...activePrices) : null,
          highestBidPaise: activeBidCount > 0 ? Math.max(...activePrices) : null,
          averageBidPaise: activeBidCount > 0 ? Math.round(sum / activeBidCount) : null,
          activeBidCount,
        },
      };
    }),
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getAssignmentRequestById(params: { requestId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const [row, candidateMyBid] = await Promise.all([
    prisma.assignmentRequest.findFirst({
      where: {
        id: params.requestId,
        deletedAt: null,
        status: { not: AssignmentRequestStatus.DELETED },
      },
      select: ASSIGNMENT_REQUEST_SELECT,
    }),
    prisma.bid.findFirst({
      where: {
        assignmentRequestId: params.requestId,
        providerId: params.auth.user.id,
      },
      orderBy: [{ createdAt: "desc" }],
      select: {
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
      },
    }),
  ]);

  if (!row || !hasCollegeAccess(params.auth, row.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  const serialized = serializeAssignmentRequest(row, params.auth.user.id);
  const myBid = row.requesterId === params.auth.user.id ? null : candidateMyBid;

  return {
    ...serialized,
    myBid,
  };
}

function validateStatusTransition(
  currentStatus: AssignmentRequestStatus,
  nextStatus: AssignmentRequestStatus,
): void {
  if (currentStatus === nextStatus) {
    return;
  }

  if (
    currentStatus === AssignmentRequestStatus.AWARDED ||
    nextStatus === AssignmentRequestStatus.AWARDED
  ) {
    throw new AppError(
      409,
      "REQUEST_ALREADY_AWARDED",
      "Awarded requests cannot change status manually",
    );
  }

  if (
    currentStatus === AssignmentRequestStatus.DELETED ||
    nextStatus === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(400, "INVALID_STATUS_TRANSITION", "Invalid request status transition");
  }

  if (currentStatus === AssignmentRequestStatus.CANCELLED) {
    throw new AppError(
      400,
      "INVALID_STATUS_TRANSITION",
      "Cancelled requests cannot be reopened or changed",
    );
  }
}

export async function updateAssignmentRequest(params: {
  requestId: string;
  auth: AuthContext;
  input: UpdateAssignmentInput;
  files: UploadedFileInput[];
}) {
  const prisma = getPrismaClient();
  const existing = await prisma.assignmentRequest.findFirst({
    where: {
      id: params.requestId,
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    include: {
      attachments: true,
    },
  });

  if (!existing || !hasCollegeAccess(params.auth, existing.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  if (existing.requesterId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the request owner can edit this assignment request");
  }

  if (existing.status === AssignmentRequestStatus.AWARDED) {
    throw new AppError(
      409,
      "REQUEST_ALREADY_AWARDED",
      "Awarded assignment requests cannot be edited once an agreement is active",
    );
  }

  if (existing.status === AssignmentRequestStatus.CANCELLED) {
    throw new AppError(400, "REQUEST_CANCELLED", "Cancelled assignment requests cannot be edited");
  }

  if (params.input.status !== undefined) {
    validateStatusTransition(existing.status, params.input.status);
  }

  const removeSet = new Set(params.input.removeAttachmentIds ?? []);
  const attachmentsToRemove = existing.attachments.filter((att) => removeSet.has(att.id));
  if (removeSet.size > 0 && attachmentsToRemove.length !== removeSet.size) {
    throw new AppError(
      400,
      "INVALID_ATTACHMENT_ID",
      "One or more selected attachments do not belong to this request",
    );
  }

  const remainingCount = existing.attachments.length - attachmentsToRemove.length;
  if (remainingCount + params.files.length > env.attachmentMaxCount) {
    throw new AppError(
      400,
      "TOO_MANY_FILES",
      `You can keep at most ${env.attachmentMaxCount} attachments per request`,
    );
  }

  const uploadedNew = await uploadValidatedFiles(existing.id, params.files);

  const budgetChanged =
    params.input.budgetPaise !== undefined && params.input.budgetPaise !== existing.budgetPaise;

  try {
    const { updated, pendingBidderIds } = await prisma.$transaction(async (tx) => {
      if (attachmentsToRemove.length > 0) {
        await tx.assignmentAttachment.deleteMany({
          where: {
            requestId: existing.id,
            id: { in: attachmentsToRemove.map((att) => att.id) },
          },
        });
      }

      if (uploadedNew.length > 0) {
        await tx.assignmentAttachment.createMany({
          data: uploadedNew.map((item) => ({
            requestId: existing.id,
            originalFilename: item.originalFilename,
            storageKey: item.key,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
          })),
        });
      }

      if (budgetChanged && params.input.budgetPaise !== undefined) {
        await tx.assignmentBudgetHistory.create({
          data: {
            assignmentRequestId: existing.id,
            previousBudgetPaise: existing.budgetPaise,
            newBudgetPaise: params.input.budgetPaise,
            changedById: params.auth.user.id,
          },
        });
      }

      const updatedRow = await tx.assignmentRequest.update({
        where: { id: existing.id },
        data: {
          ...(params.input.title !== undefined ? { title: params.input.title } : {}),
          ...(params.input.description !== undefined
            ? { description: params.input.description }
            : {}),
          ...(params.input.additionalInstructions !== undefined
            ? { additionalInstructions: params.input.additionalInstructions }
            : {}),
          ...(params.input.category !== undefined ? { category: params.input.category } : {}),
          ...(params.input.budgetPaise !== undefined
            ? {
                budgetPaise: params.input.budgetPaise,
                ...(existing.originalBudgetPaise === null
                  ? { originalBudgetPaise: existing.budgetPaise }
                  : {}),
              }
            : {}),
          ...(params.input.isBudgetFlexible !== undefined
            ? { isBudgetFlexible: params.input.isBudgetFlexible }
            : {}),
          ...(params.input.deadline !== undefined ? { deadline: params.input.deadline } : {}),
          ...(params.input.status !== undefined ? { status: params.input.status } : {}),
        },
        select: ASSIGNMENT_REQUEST_SELECT,
      });

      const bidderRows = budgetChanged
        ? await tx.bid.findMany({
            where: {
              assignmentRequestId: existing.id,
              status: BidStatus.PENDING,
            },
            select: { providerId: true },
          })
        : [];

      return {
        updated: updatedRow,
        pendingBidderIds: bidderRows.map((b) => b.providerId),
      };
    });

    await Promise.all(
      attachmentsToRemove.map((att) => deleteStoredObject(att.storageKey).catch(() => undefined)),
    );

    if (budgetChanged && pendingBidderIds.length > 0) {
      await notifyPendingBiddersOfBudgetUpdate({
        requestId: updated.id,
        requestTitle: updated.title,
        previousBudgetPaise: existing.budgetPaise,
        newBudgetPaise: updated.budgetPaise,
        recipientIds: pendingBidderIds,
      });
    }

    if (budgetChanged || params.input.status !== undefined) {
      emitToAssignment(updated.id, "bidding:updated", {
        requestId: updated.id,
        event: budgetChanged ? "budget_updated" : "status_updated",
      });
    }

    return serializeAssignmentRequest(updated, params.auth.user.id);
  } catch (error) {
    await Promise.all(
      uploadedNew.map((item) => deleteStoredObject(item.key).catch(() => undefined)),
    );
    throw error;
  }
}

async function notifyPendingBiddersOfBudgetUpdate(params: {
  requestId: string;
  requestTitle: string;
  previousBudgetPaise: number;
  newBudgetPaise: number;
  recipientIds: string[];
}) {
  const prevInr = (params.previousBudgetPaise / 100).toLocaleString("en-IN");
  const nextInr = (params.newBudgetPaise / 100).toLocaleString("en-IN");
  const uniqueIds = [...new Set(params.recipientIds)];

  await Promise.allSettled(
    uniqueIds.map((userId) =>
      createAndDispatchNotification({
        userId,
        type: NotificationType.BUDGET_UPDATED,
        title: "Request budget updated",
        body: `Budget for "${params.requestTitle}" was updated from ₹${prevInr} to ₹${nextInr}.`,
        actionUrl: `/assignments/${params.requestId}`,
        entityType: "ASSIGNMENT_REQUEST",
        entityId: params.requestId,
      }),
    ),
  );
}

export async function updateAssignmentBudget(params: {
  requestId: string;
  auth: AuthContext;
  input: UpdateAssignmentBudgetInput;
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.assignmentRequest.findFirst({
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
      budgetPaise: true,
      originalBudgetPaise: true,
      isBudgetFlexible: true,
    },
  });

  if (!existing || !hasCollegeAccess(params.auth, existing.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  if (existing.requesterId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the request owner can update the budget");
  }

  if (existing.status === AssignmentRequestStatus.AWARDED) {
    throw new AppError(
      409,
      "REQUEST_ALREADY_AWARDED",
      "Budget cannot be modified after a proposal has been accepted and awarded",
    );
  }

  if (existing.status === AssignmentRequestStatus.CANCELLED) {
    throw new AppError(400, "REQUEST_CANCELLED", "Cancelled assignment requests cannot be edited");
  }

  const budgetChanged = params.input.budgetPaise !== existing.budgetPaise;
  const flexibilityChanged =
    params.input.isBudgetFlexible !== undefined &&
    params.input.isBudgetFlexible !== existing.isBudgetFlexible;

  if (!budgetChanged && !flexibilityChanged) {
    const unchanged = await prisma.assignmentRequest.findUniqueOrThrow({
      where: { id: existing.id },
      select: ASSIGNMENT_REQUEST_SELECT,
    });
    return serializeAssignmentRequest(unchanged, params.auth.user.id);
  }

  const { updated, pendingBidderIds } = await prisma.$transaction(async (tx) => {
    if (budgetChanged) {
      await tx.assignmentBudgetHistory.create({
        data: {
          assignmentRequestId: existing.id,
          previousBudgetPaise: existing.budgetPaise,
          newBudgetPaise: params.input.budgetPaise,
          changedById: params.auth.user.id,
          reason: params.input.reason ?? null,
        },
      });
    }

    const updatedRow = await tx.assignmentRequest.update({
      where: { id: existing.id },
      data: {
        budgetPaise: params.input.budgetPaise,
        ...(existing.originalBudgetPaise === null
          ? { originalBudgetPaise: existing.budgetPaise }
          : {}),
        ...(params.input.isBudgetFlexible !== undefined
          ? { isBudgetFlexible: params.input.isBudgetFlexible }
          : {}),
      },
      select: ASSIGNMENT_REQUEST_SELECT,
    });

    const bidderRows = budgetChanged
      ? await tx.bid.findMany({
          where: {
            assignmentRequestId: existing.id,
            status: BidStatus.PENDING,
          },
          select: { providerId: true },
        })
      : [];

    return {
      updated: updatedRow,
      pendingBidderIds: bidderRows.map((b) => b.providerId),
    };
  });

  if (budgetChanged && pendingBidderIds.length > 0) {
    await notifyPendingBiddersOfBudgetUpdate({
      requestId: updated.id,
      requestTitle: updated.title,
      previousBudgetPaise: existing.budgetPaise,
      newBudgetPaise: updated.budgetPaise,
      recipientIds: pendingBidderIds,
    });
  }

  if (budgetChanged) {
    emitToAssignment(updated.id, "bidding:updated", {
      requestId: updated.id,
      event: "budget_updated",
    });
  }

  return serializeAssignmentRequest(updated, params.auth.user.id);
}

export async function deleteAssignmentRequest(params: { requestId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const existing = await prisma.assignmentRequest.findFirst({
    where: {
      id: params.requestId,
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    include: {
      attachments: true,
    },
  });

  if (!existing || !hasCollegeAccess(params.auth, existing.collegeId)) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  if (existing.requesterId !== params.auth.user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the request owner can delete this assignment request",
    );
  }

  if (existing.status === AssignmentRequestStatus.AWARDED) {
    throw new AppError(
      409,
      "REQUEST_ALREADY_AWARDED",
      "Awarded assignment requests with an active agreement cannot be deleted",
    );
  }

  // Delete stored attachment files before finalizing soft-deletion in database.
  await Promise.all(existing.attachments.map((att) => deleteStoredObject(att.storageKey)));

  const now = new Date();
  await prisma.$transaction([
    prisma.assignmentAttachment.deleteMany({
      where: { requestId: existing.id },
    }),
    prisma.assignmentRequest.update({
      where: { id: existing.id },
      data: {
        status: AssignmentRequestStatus.DELETED,
        deletedAt: now,
      },
    }),
  ]);
}

export async function getAttachmentForDownload(params: {
  requestId: string;
  attachmentId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();

  const attachment = await prisma.assignmentAttachment.findFirst({
    where: {
      id: params.attachmentId,
      requestId: params.requestId,
      request: {
        deletedAt: null,
        status: { not: AssignmentRequestStatus.DELETED },
      },
    },
    include: {
      request: {
        select: {
          collegeId: true,
        },
      },
    },
  });

  if (!attachment || !hasCollegeAccess(params.auth, attachment.request.collegeId)) {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");
  }

  const buffer = await readStoredObject(attachment.storageKey);

  return {
    buffer,
    originalFilename: attachment.originalFilename,
    mimeType: attachment.mimeType,
  };
}
