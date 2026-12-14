import {
  AccountStatus,
  AssignmentRequestStatus,
  ConversationType,
  MessageType,
  Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { emitToConversation, emitToUser } from "../../realtime/socket.js";
import {
  deleteStoredObject,
  readStoredObject,
  uploadMessageAttachmentObject,
  type UploadedMessageAttachmentMetadata,
} from "../../services/storage/storage.service.js";
import { logger } from "../../utils/logger.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import { dispatchNewMessageNotifications } from "../notifications/notifications.service.js";
import type {
  ListConversationsQuery,
  ListMessagesQuery,
  SendMessageInput,
} from "./messaging.schemas.js";

export interface ProductConversationContext {
  productListingId: string;
  sellerUserId: string;
  collegeId: string;
  title: string;
}

export type ProductConversationResolver = (
  productListingId: string,
  auth: AuthContext,
) => Promise<ProductConversationContext | null>;

let productConversationResolver: ProductConversationResolver | null = null;

/**
 * Allows the future Buy & Sell module to register product listing lookup and seller
 * authorization without introducing placeholder listing tables in Phase 6.
 */
export function registerProductConversationResolver(
  resolver: ProductConversationResolver | null,
): void {
  productConversationResolver = resolver;
}

const PARTICIPANT_USER_SELECT = {
  id: true,
  profile: {
    select: {
      fullName: true,
      username: true,
      profileImageUrl: true,
    },
  },
} satisfies Prisma.UserSelect;

const CONVERSATION_LIST_SELECT = {
  id: true,
  type: true,
  collegeId: true,
  directPairKey: true,
  jobAgreementId: true,
  productListingId: true,
  productContextTitle: true,
  lastMessageId: true,
  lastMessagePreview: true,
  lastMessageAt: true,
  createdAt: true,
  updatedAt: true,
  participants: {
    select: {
      id: true,
      userId: true,
      unreadCount: true,
      lastReadMessageId: true,
      lastReadAt: true,
      joinedAt: true,
      user: {
        select: PARTICIPANT_USER_SELECT,
      },
    },
  },
  jobAgreement: {
    select: {
      id: true,
      assignmentRequestId: true,
      jobStatus: true,
      agreedPricePaise: true,
      agreedDeadline: true,
      assignmentRequest: {
        select: {
          title: true,
        },
      },
    },
  },
} satisfies Prisma.ConversationSelect;

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  senderId: true,
  type: true,
  body: true,
  metadata: true,
  createdAt: true,
  sender: {
    select: PARTICIPANT_USER_SELECT,
  },
  attachments: {
    orderBy: [{ createdAt: "asc" as const }],
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      isImage: true,
      createdAt: true,
    },
  },
} satisfies Prisma.MessageSelect;

type ConversationRow = Prisma.ConversationGetPayload<{ select: typeof CONVERSATION_LIST_SELECT }>;
type MessageRow = Prisma.MessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

export function buildDirectPairKey(userA: string, userB: string): string {
  return [userA, userB].sort().join(":");
}

function serializeParticipant(participant: ConversationRow["participants"][number]) {
  return {
    userId: participant.userId,
    fullName: participant.user.profile?.fullName ?? "CampusOS Student",
    username: participant.user.profile?.username ?? "student",
    profileImageUrl: participant.user.profile?.profileImageUrl ?? null,
    lastReadMessageId: participant.lastReadMessageId,
    lastReadAt: participant.lastReadAt,
  };
}

function resolveConversationTitle(row: ConversationRow, otherName: string): string {
  if (row.type === ConversationType.JOB) {
    return row.jobAgreement?.assignmentRequest.title ?? "Assignment Job Chat";
  }
  if (row.type === ConversationType.PRODUCT) {
    return row.productContextTitle ?? "Product Conversation";
  }
  return otherName;
}

export function serializeConversation(row: ConversationRow, currentUserId: string) {
  const me = row.participants.find((p) => p.userId === currentUserId);
  const other = row.participants.find((p) => p.userId !== currentUserId) ?? me ?? null;
  const serializedOther = other ? serializeParticipant(other) : null;
  const title = resolveConversationTitle(row, serializedOther?.fullName ?? "Direct Message");

  return {
    id: row.id,
    type: row.type,
    collegeId: row.collegeId,
    jobAgreementId: row.jobAgreementId,
    productListingId: row.productListingId,
    productContextTitle: row.productContextTitle,
    title,
    lastMessageId: row.lastMessageId,
    lastMessagePreview: row.lastMessagePreview,
    lastMessageAt: row.lastMessageAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    unreadCount: me?.unreadCount ?? 0,
    myLastReadMessageId: me?.lastReadMessageId ?? null,
    myLastReadAt: me?.lastReadAt ?? null,
    otherParticipant: serializedOther,
    job: row.jobAgreement
      ? {
          id: row.jobAgreement.id,
          assignmentRequestId: row.jobAgreement.assignmentRequestId,
          title: row.jobAgreement.assignmentRequest.title,
          jobStatus: row.jobAgreement.jobStatus,
          agreedPricePaise: row.jobAgreement.agreedPricePaise,
          agreedDeadline: row.jobAgreement.agreedDeadline,
        }
      : null,
  };
}

export function serializeMessage(row: MessageRow) {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    type: row.type,
    body: row.body,
    metadata: row.metadata,
    createdAt: row.createdAt,
    sender: row.sender
      ? {
          id: row.sender.id,
          fullName: row.sender.profile?.fullName ?? "CampusOS Student",
          username: row.sender.profile?.username ?? "student",
          profileImageUrl: row.sender.profile?.profileImageUrl ?? null,
        }
      : null,
    attachments: row.attachments.map((att) => ({
      id: att.id,
      originalName: att.originalName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      isImage: att.isImage,
      downloadUrl: `/api/messages/attachments/${att.id}`,
      createdAt: att.createdAt,
    })),
  };
}

function buildMessagePreview(params: {
  body?: string | null;
  attachments: Array<{ originalName: string; isImage: boolean }>;
}): string {
  const trimmed = params.body?.trim();
  if (trimmed) {
    return trimmed.length > 140 ? `${trimmed.slice(0, 137)}...` : trimmed;
  }
  const first = params.attachments[0];
  if (first) {
    return first.isImage
      ? params.attachments.length > 1
        ? `Sent ${params.attachments.length} images`
        : "Sent an image"
      : `Sent ${first.originalName}`;
  }
  return "New message";
}

function isUniqueConstraintError(error: unknown, fieldNames: string[]): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
    return fieldNames.some((field) => target.includes(field));
  }
  return false;
}

export async function getTotalUnreadMessageCount(userId: string): Promise<number> {
  const prisma = getPrismaClient();
  const agg = await prisma.conversationParticipant.aggregate({
    where: { userId },
    _sum: { unreadCount: true },
  });
  return agg._sum.unreadCount ?? 0;
}

async function emitUnreadCountForUser(userId: string): Promise<void> {
  const unreadCount = await getTotalUnreadMessageCount(userId);
  emitToUser(userId, "messaging:unread_count", { unreadCount });
}

async function assertConversationParticipantId(conversationId: string, userId: string) {
  const prisma = getPrismaClient();
  const participant = await prisma.conversationParticipant.findUnique({
    where: {
      conversationId_userId: {
        conversationId,
        userId,
      },
    },
    select: { id: true },
  });

  if (!participant) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }
}

async function assertConversationParticipant(conversationId: string, userId: string) {
  const prisma = getPrismaClient();
  const row = await prisma.conversation.findFirst({
    where: {
      id: conversationId,
      participants: {
        some: { userId },
      },
    },
    select: CONVERSATION_LIST_SELECT,
  });

  if (!row) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }

  return row;
}

export async function getOrCreateDirectConversation(params: {
  auth: AuthContext;
  recipientUserId: string;
}) {
  const prisma = getPrismaClient();
  const senderId = params.auth.user.id;
  const recipientId = params.recipientUserId;

  if (senderId === recipientId) {
    throw new AppError(400, "CANNOT_MESSAGE_SELF", "You cannot start a conversation with yourself");
  }

  const blockRecord = await prisma.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: senderId, blockedUserId: recipientId },
        { blockerId: recipientId, blockedUserId: senderId },
      ],
    },
    select: { id: true },
  });
  if (blockRecord) {
    throw new AppError(
      403,
      "USER_BLOCKED",
      "Direct messaging is disabled because one participant has blocked the other",
    );
  }

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: {
      id: true,
      accountStatus: true,
      emailVerifiedAt: true,
      memberships: {
        select: { collegeId: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (
    !recipient ||
    recipient.accountStatus !== AccountStatus.ACTIVE ||
    !recipient.emailVerifiedAt
  ) {
    throw new AppError(404, "USER_NOT_FOUND", "Recipient student account not found");
  }

  const senderCollegeIds = new Set(params.auth.memberships.map((m) => m.collegeId));
  const sharedCollege = recipient.memberships.find((m) => senderCollegeIds.has(m.collegeId));
  const resolvedCollegeId = sharedCollege?.collegeId ?? params.auth.memberships[0]?.collegeId;

  if (!resolvedCollegeId) {
    throw new AppError(
      403,
      "NO_COLLEGE_MEMBERSHIP",
      "A campus membership is required to message other students",
    );
  }

  if (!sharedCollege) {
    throw new AppError(
      403,
      "COLLEGE_MISMATCH",
      "You can only message students within your campus community",
    );
  }

  const pairKey = buildDirectPairKey(senderId, recipientId);

  const existing = await prisma.conversation.findUnique({
    where: { directPairKey: pairKey },
    select: CONVERSATION_LIST_SELECT,
  });

  if (existing) {
    return serializeConversation(existing, senderId);
  }

  try {
    const created = await prisma.conversation.create({
      data: {
        type: ConversationType.DIRECT,
        collegeId: resolvedCollegeId,
        directPairKey: pairKey,
        participants: {
          create: [{ userId: senderId }, { userId: recipientId }],
        },
      },
      select: CONVERSATION_LIST_SELECT,
    });

    return serializeConversation(created, senderId);
  } catch (error) {
    if (isUniqueConstraintError(error, ["directPairKey", "conversations_directPairKey_key"])) {
      const concurrentExisting = await prisma.conversation.findUniqueOrThrow({
        where: { directPairKey: pairKey },
        select: CONVERSATION_LIST_SELECT,
      });
      return serializeConversation(concurrentExisting, senderId);
    }
    throw error;
  }
}

export async function ensureJobConversationInTx(
  tx: Prisma.TransactionClient,
  params: {
    jobId: string;
    collegeId: string;
    requesterId: string;
    providerId: string;
  },
): Promise<{ id: string; created: boolean }> {
  const existing = await tx.conversation.findUnique({
    where: { jobAgreementId: params.jobId },
    select: { id: true },
  });

  if (existing) {
    return { id: existing.id, created: false };
  }

  const created = await tx.conversation.create({
    data: {
      type: ConversationType.JOB,
      collegeId: params.collegeId,
      jobAgreementId: params.jobId,
      participants: {
        create: [{ userId: params.requesterId }, { userId: params.providerId }],
      },
    },
    select: { id: true },
  });

  return { id: created.id, created: true };
}

export async function getOrCreateJobConversationForParticipant(params: {
  auth: AuthContext;
  jobId: string;
}) {
  const prisma = getPrismaClient();

  const job = await prisma.jobAgreement.findUnique({
    where: { id: params.jobId },
    select: {
      id: true,
      requesterId: true,
      providerId: true,
      collegeId: true,
      assignmentRequest: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !job ||
    job.assignmentRequest.deletedAt !== null ||
    job.assignmentRequest.status === AssignmentRequestStatus.DELETED ||
    !hasCollegeAccess(params.auth, job.collegeId) ||
    (job.requesterId !== params.auth.user.id && job.providerId !== params.auth.user.id)
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const existing = await prisma.conversation.findUnique({
    where: { jobAgreementId: job.id },
    select: CONVERSATION_LIST_SELECT,
  });

  if (existing) {
    return serializeConversation(existing, params.auth.user.id);
  }

  try {
    const created = await prisma.conversation.create({
      data: {
        type: ConversationType.JOB,
        collegeId: job.collegeId,
        jobAgreementId: job.id,
        participants: {
          create: [{ userId: job.requesterId }, { userId: job.providerId }],
        },
      },
      select: CONVERSATION_LIST_SELECT,
    });
    return serializeConversation(created, params.auth.user.id);
  } catch (error) {
    if (isUniqueConstraintError(error, ["jobAgreementId", "conversations_jobAgreementId_key"])) {
      const concurrentExisting = await prisma.conversation.findUniqueOrThrow({
        where: { jobAgreementId: job.id },
        select: CONVERSATION_LIST_SELECT,
      });
      return serializeConversation(concurrentExisting, params.auth.user.id);
    }
    throw error;
  }
}

export async function getOrCreateProductConversation(params: {
  auth: AuthContext;
  productListingId: string;
}) {
  if (!productConversationResolver) {
    throw new AppError(
      501,
      "PRODUCT_MARKETPLACE_NOT_ENABLED",
      "Buy & Sell product conversations will become available once the Buy & Sell marketplace launches",
    );
  }

  const context = await productConversationResolver(params.productListingId, params.auth);
  if (!context) {
    throw new AppError(404, "PRODUCT_LISTING_NOT_FOUND", "Product listing not found");
  }

  if (context.sellerUserId === params.auth.user.id) {
    throw new AppError(
      400,
      "CANNOT_MESSAGE_SELF",
      "You cannot start a product inquiry conversation on your own listing",
    );
  }

  const prisma = getPrismaClient();
  const existing = await prisma.conversation.findFirst({
    where: {
      type: ConversationType.PRODUCT,
      productListingId: context.productListingId,
      AND: [
        { participants: { some: { userId: params.auth.user.id } } },
        { participants: { some: { userId: context.sellerUserId } } },
      ],
    },
    select: CONVERSATION_LIST_SELECT,
  });

  if (existing) {
    return serializeConversation(existing, params.auth.user.id);
  }

  const created = await prisma.conversation.create({
    data: {
      type: ConversationType.PRODUCT,
      collegeId: context.collegeId,
      productListingId: context.productListingId,
      productContextTitle: context.title,
      participants: {
        create: [{ userId: params.auth.user.id }, { userId: context.sellerUserId }],
      },
    },
    select: CONVERSATION_LIST_SELECT,
  });

  return serializeConversation(created, params.auth.user.id);
}

export async function postJobSystemMessage(params: {
  jobId: string;
  collegeId: string;
  requesterId: string;
  providerId: string;
  body: string;
  metadata?: Prisma.InputJsonValue;
}): Promise<void> {
  const prisma = getPrismaClient();

  try {
    const result = await prisma.$transaction(async (tx) => {
      let conversation = await tx.conversation.findUnique({
        where: { jobAgreementId: params.jobId },
        select: { id: true },
      });

      if (!conversation) {
        const ensured = await ensureJobConversationInTx(tx, {
          jobId: params.jobId,
          collegeId: params.collegeId,
          requesterId: params.requesterId,
          providerId: params.providerId,
        });
        conversation = { id: ensured.id };
      }

      const message = await tx.message.create({
        data: {
          conversationId: conversation.id,
          senderId: null,
          type: MessageType.SYSTEM,
          body: params.body,
          ...(params.metadata !== undefined ? { metadata: params.metadata } : {}),
        },
        select: MESSAGE_SELECT,
      });

      const preview = buildMessagePreview({ body: params.body, attachments: [] });
      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageId: message.id,
          lastMessagePreview: preview,
          lastMessageAt: message.createdAt,
        },
      });

      const refreshedConversation = await tx.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
        select: CONVERSATION_LIST_SELECT,
      });

      return { message, conversation: refreshedConversation };
    });

    const serializedMessage = serializeMessage(result.message);
    emitToConversation(result.conversation.id, "message:new", {
      conversationId: result.conversation.id,
      message: serializedMessage,
    });

    for (const participant of result.conversation.participants) {
      emitToUser(participant.userId, "conversation:updated", {
        conversation: serializeConversation(result.conversation, participant.userId),
        message: serializedMessage,
      });
    }
  } catch (error) {
    logger.warn("Failed to post job system message", {
      jobId: params.jobId,
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function listConversations(params: {
  auth: AuthContext;
  query: ListConversationsQuery;
}) {
  const prisma = getPrismaClient();
  const userId = params.auth.user.id;
  const offset = (params.query.page - 1) * params.query.limit;
  const search = params.query.search?.trim();

  const where: Prisma.ConversationWhereInput = {
    participants: {
      some: { userId },
    },
    ...(params.query.type !== "ALL" ? { type: params.query.type } : {}),
    ...(search
      ? {
          OR: [
            {
              participants: {
                some: {
                  userId: { not: userId },
                  user: {
                    profile: {
                      OR: [
                        { fullName: { contains: search, mode: "insensitive" } },
                        { username: { contains: search, mode: "insensitive" } },
                      ],
                    },
                  },
                },
              },
            },
            {
              jobAgreement: {
                assignmentRequest: {
                  title: { contains: search, mode: "insensitive" },
                },
              },
            },
            {
              productContextTitle: { contains: search, mode: "insensitive" },
            },
          ],
        }
      : {}),
  };

  const [total, totalUnreadCount, rows] = await Promise.all([
    prisma.conversation.count({ where }),
    getTotalUnreadMessageCount(userId),
    prisma.conversation.findMany({
      where,
      orderBy: [{ lastMessageAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: CONVERSATION_LIST_SELECT,
    }),
  ]);

  return {
    conversations: rows.map((row) => serializeConversation(row, userId)),
    totalUnreadCount,
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getConversationDetails(params: {
  auth: AuthContext;
  conversationId: string;
}) {
  const row = await assertConversationParticipant(params.conversationId, params.auth.user.id);
  return {
    conversation: serializeConversation(row, params.auth.user.id),
  };
}

export async function listMessages(params: {
  auth: AuthContext;
  conversationId: string;
  query: ListMessagesQuery;
}) {
  const prisma = getPrismaClient();

  let conversation: ConversationRow;
  let rowsPlusOne: MessageRow[];

  if (!params.query.cursor) {
    [conversation, rowsPlusOne] = await Promise.all([
      assertConversationParticipant(params.conversationId, params.auth.user.id),
      prisma.message.findMany({
        where: {
          conversationId: params.conversationId,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: params.query.limit + 1,
        select: MESSAGE_SELECT,
      }),
    ]);
  } else {
    const [convRow, cursorRow] = await Promise.all([
      assertConversationParticipant(params.conversationId, params.auth.user.id),
      prisma.message.findFirst({
        where: {
          id: params.query.cursor,
          conversationId: params.conversationId,
        },
        select: { createdAt: true },
      }),
    ]);
    conversation = convRow;
    const cursorCreatedAt = cursorRow?.createdAt ?? null;
    rowsPlusOne = await prisma.message.findMany({
      where: {
        conversationId: params.conversationId,
        ...(cursorCreatedAt ? { createdAt: { lt: cursorCreatedAt } } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: params.query.limit + 1,
      select: MESSAGE_SELECT,
    });
  }

  const hasMore = rowsPlusOne.length > params.query.limit;
  const pageRows = hasMore ? rowsPlusOne.slice(0, params.query.limit) : rowsPlusOne;
  const chronological = [...pageRows].reverse();
  const nextCursor = hasMore ? (chronological[0]?.id ?? null) : null;

  return {
    conversation: serializeConversation(conversation, params.auth.user.id),
    messages: chronological.map(serializeMessage),
    pagination: {
      hasMore,
      nextCursor,
    },
  };
}

export async function sendMessage(params: {
  auth: AuthContext;
  conversationId: string;
  input: SendMessageInput;
  files: UploadedFileInput[];
}) {
  const prisma = getPrismaClient();
  const senderId = params.auth.user.id;
  const bodyText = params.input.body?.trim() ?? "";

  if (!bodyText && params.files.length === 0) {
    throw new AppError(400, "EMPTY_MESSAGE", "Enter a message or attach at least one file");
  }

  if (params.files.length > env.attachmentMaxCount) {
    throw new AppError(
      400,
      "TOO_MANY_FILES",
      `You can attach at most ${env.attachmentMaxCount} files per message`,
    );
  }

  await assertConversationParticipantId(params.conversationId, senderId);

  const conv = await prisma.conversation.findUnique({
    where: { id: params.conversationId },
    select: {
      type: true,
      participants: { select: { userId: true } },
    },
  });
  if (conv?.type === ConversationType.DIRECT) {
    const otherUserId = conv.participants.find((p) => p.userId !== senderId)?.userId;
    if (otherUserId) {
      const blockRecord = await prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: senderId, blockedUserId: otherUserId },
            { blockerId: otherUserId, blockedUserId: senderId },
          ],
        },
        select: { id: true },
      });
      if (blockRecord) {
        throw new AppError(
          403,
          "USER_BLOCKED",
          "You cannot send direct messages while a block is active between participants",
        );
      }
    }
  }

  const uploadedAttachments: UploadedMessageAttachmentMetadata[] = [];

  try {
    for (const file of params.files) {
      const meta = await uploadMessageAttachmentObject({
        conversationId: params.conversationId,
        buffer: file.buffer,
        originalFilename: file.originalname,
        declaredMimeType: file.mimetype,
      });
      uploadedAttachments.push(meta);
    }

    const messageType: MessageType =
      uploadedAttachments.length === 0
        ? MessageType.TEXT
        : uploadedAttachments.every((item) => item.isImage)
          ? MessageType.IMAGE
          : MessageType.FILE;

    const preview = buildMessagePreview({
      body: bodyText || null,
      attachments: uploadedAttachments.map((item) => ({
        originalName: item.originalFilename,
        isImage: item.isImage,
      })),
    });

    const { messageRow, updatedConversation } = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const createdMessage = await tx.message.create({
        data: {
          conversationId: params.conversationId,
          senderId,
          type: messageType,
          body: bodyText || null,
          ...(uploadedAttachments.length > 0
            ? {
                attachments: {
                  create: uploadedAttachments.map((att) => ({
                    storageKey: att.key,
                    originalName: att.originalFilename,
                    mimeType: att.mimeType,
                    sizeBytes: att.sizeBytes,
                    isImage: att.isImage,
                  })),
                },
              }
            : {}),
        },
        select: MESSAGE_SELECT,
      });

      const [, refreshedConversation] = await Promise.all([
        tx.$executeRaw`
          UPDATE "conversation_participants"
          SET
            "unreadCount" = CASE WHEN "userId" = ${senderId} THEN 0 ELSE "unreadCount" + 1 END,
            "lastReadMessageId" = CASE WHEN "userId" = ${senderId} THEN ${createdMessage.id} ELSE "lastReadMessageId" END,
            "lastReadAt" = CASE WHEN "userId" = ${senderId} THEN ${now} ELSE "lastReadAt" END
          WHERE "conversationId" = ${params.conversationId}
        `,
        tx.conversation.update({
          where: { id: params.conversationId },
          data: {
            lastMessageId: createdMessage.id,
            lastMessagePreview: preview,
            lastMessageAt: createdMessage.createdAt,
          },
          select: CONVERSATION_LIST_SELECT,
        }),
      ]);

      return {
        messageRow: createdMessage,
        updatedConversation: refreshedConversation,
      };
    });

    const serializedMessage = serializeMessage(messageRow);
    const senderName = params.auth.profile?.fullName ?? "A classmate";

    emitToConversation(params.conversationId, "message:new", {
      conversationId: params.conversationId,
      message: serializedMessage,
    });

    for (const participant of updatedConversation.participants) {
      const serializedForUser = serializeConversation(updatedConversation, participant.userId);
      emitToUser(participant.userId, "conversation:updated", {
        conversation: serializedForUser,
        message: serializedMessage,
      });
    }

    // Persist in-app notification reliably in parallel for non-sender participants,
    // while pushing total unread count updates asynchronously without blocking HTTP 201.
    const recipients = updatedConversation.participants.filter((p) => p.userId !== senderId);
    if (recipients.length > 0) {
      await Promise.all(
        recipients.map((participant) => {
          const serializedForUser = serializeConversation(updatedConversation, participant.userId);
          return dispatchNewMessageNotifications({
            recipientUserId: participant.userId,
            senderName,
            conversationId: params.conversationId,
            conversationTitle: serializedForUser.title,
            messagePreview: preview,
          }).catch(() => undefined);
        }),
      );
    }

    void Promise.all(
      updatedConversation.participants.map((participant) =>
        emitUnreadCountForUser(participant.userId).catch(() => undefined),
      ),
    );

    return {
      message: serializedMessage,
      conversation: serializeConversation(updatedConversation, senderId),
    };
  } catch (error) {
    await Promise.all(
      uploadedAttachments.map((item) => deleteStoredObject(item.key).catch(() => undefined)),
    );
    throw error;
  }
}

export async function markConversationRead(params: { auth: AuthContext; conversationId: string }) {
  const prisma = getPrismaClient();
  const userId = params.auth.user.id;
  const conversation = await assertConversationParticipant(params.conversationId, userId);

  const now = new Date();
  const lastReadMessageId = conversation.lastMessageId;

  await prisma.conversationParticipant.updateMany({
    where: {
      conversationId: conversation.id,
      userId,
    },
    data: {
      unreadCount: 0,
      lastReadAt: now,
      ...(lastReadMessageId ? { lastReadMessageId } : {}),
    },
  });

  const refreshed = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversation.id },
    select: CONVERSATION_LIST_SELECT,
  });

  const readPayload = {
    conversationId: conversation.id,
    userId,
    lastReadMessageId,
    lastReadAt: now,
  };

  emitToConversation(conversation.id, "conversation:read", readPayload);
  for (const participant of refreshed.participants) {
    emitToUser(participant.userId, "conversation:read", readPayload);
  }
  await emitUnreadCountForUser(userId);

  return {
    conversation: serializeConversation(refreshed, userId),
    totalUnreadCount: await getTotalUnreadMessageCount(userId),
  };
}

export async function getMessageAttachmentForDownload(params: {
  auth: AuthContext;
  attachmentId: string;
}) {
  const prisma = getPrismaClient();

  const attachment = await prisma.messageAttachment.findFirst({
    where: {
      id: params.attachmentId,
      message: {
        conversation: {
          participants: {
            some: { userId: params.auth.user.id },
          },
        },
      },
    },
    select: {
      storageKey: true,
      originalName: true,
      mimeType: true,
      isImage: true,
    },
  });

  if (!attachment) {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Message attachment not found");
  }

  const buffer = await readStoredObject(attachment.storageKey);

  return {
    buffer,
    originalFilename: attachment.originalName,
    mimeType: attachment.mimeType,
    isImage: attachment.isImage,
  };
}
