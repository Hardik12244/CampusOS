import {
  AccountStatus,
  NotificationType,
  getPrismaClient,
  type Notification,
} from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import { emitToUser, isUserOnline, isUserViewingConversation } from "../../realtime/socket.js";
import {
  sendActivityAlertEmail,
  sendUnreadMessageEmail,
} from "../../services/email/email.service.js";
import { logger } from "../../utils/logger.js";
import type { ListNotificationsQuery } from "./notifications.schemas.js";

const MESSAGE_EMAIL_COOLDOWN_MS = 15 * 60 * 1000;
const NOTIFICATION_DEDUP_WINDOW_MS = 10 * 60 * 1000;

export interface SerializedNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}

export function serializeNotification(row: Notification): SerializedNotification {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    body: row.body,
    actionUrl: row.actionUrl,
    entityType: row.entityType,
    entityId: row.entityId,
    isRead: row.isRead,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const prisma = getPrismaClient();
  return prisma.notification.count({
    where: { userId, isRead: false },
  });
}

export async function createAndDispatchNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  email?: {
    subject: string;
    heading: string;
    body: string;
    ctaLabel: string;
    actionPath: string;
  };
}): Promise<SerializedNotification> {
  const prisma = getPrismaClient();

  const created = await prisma.notification.create({
    data: {
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      actionUrl: params.actionUrl ?? null,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
    },
  });

  const serialized = serializeNotification(created);
  const unreadCount = await getUnreadNotificationCount(params.userId);

  emitToUser(params.userId, "notification:new", {
    notification: serialized,
    unreadCount,
  });
  emitToUser(params.userId, "notification:unread_count", { unreadCount });

  if (params.email) {
    const emailSpec = params.email;
    void prisma.user
      .findUnique({
        where: { id: params.userId },
        select: { email: true, accountStatus: true, emailVerifiedAt: true },
      })
      .then(async (user) => {
        if (!user || user.accountStatus !== AccountStatus.ACTIVE || !user.emailVerifiedAt) {
          return;
        }
        await sendActivityAlertEmail({
          to: user.email,
          subject: emailSpec.subject,
          heading: emailSpec.heading,
          body: emailSpec.body,
          ctaLabel: emailSpec.ctaLabel,
          actionPath: emailSpec.actionPath,
        });
      })
      .catch((error) => {
        logger.warn("Failed to dispatch activity notification email", {
          userId: params.userId,
          type: params.type,
          message: error instanceof Error ? error.message : "Unknown error",
        });
      });
  }

  return serialized;
}

export async function dispatchNewMessageNotifications(params: {
  recipientUserId: string;
  senderName: string;
  conversationId: string;
  conversationTitle: string;
  messagePreview: string;
}): Promise<void> {
  const prisma = getPrismaClient();
  const isActivelyViewing = isUserViewingConversation(
    params.recipientUserId,
    params.conversationId,
  );

  if (!isActivelyViewing) {
    const dedupCutoff = new Date(Date.now() - NOTIFICATION_DEDUP_WINDOW_MS);
    const recentUnread = await prisma.notification.findFirst({
      where: {
        userId: params.recipientUserId,
        type: NotificationType.NEW_MESSAGE,
        entityType: "CONVERSATION",
        entityId: params.conversationId,
        isRead: false,
        createdAt: { gte: dedupCutoff },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    const title = `Message from ${params.senderName}`;
    const body = params.messagePreview;
    const actionUrl = `/messages?conversationId=${encodeURIComponent(params.conversationId)}`;

    const notificationRow = recentUnread
      ? await prisma.notification.update({
          where: { id: recentUnread.id },
          data: {
            title,
            body,
            actionUrl,
            createdAt: new Date(),
          },
        })
      : await prisma.notification.create({
          data: {
            userId: params.recipientUserId,
            type: NotificationType.NEW_MESSAGE,
            title,
            body,
            actionUrl,
            entityType: "CONVERSATION",
            entityId: params.conversationId,
          },
        });

    const unreadCount = await getUnreadNotificationCount(params.recipientUserId);
    const serialized = serializeNotification(notificationRow);
    emitToUser(params.recipientUserId, "notification:new", {
      notification: serialized,
      unreadCount,
    });
    emitToUser(params.recipientUserId, "notification:unread_count", { unreadCount });
  }

  if (!isUserOnline(params.recipientUserId)) {
    const now = new Date();
    const cooldownCutoff = new Date(now.getTime() - MESSAGE_EMAIL_COOLDOWN_MS);

    const claim = await prisma.conversationParticipant.updateMany({
      where: {
        conversationId: params.conversationId,
        userId: params.recipientUserId,
        OR: [{ lastEmailedAt: null }, { lastEmailedAt: { lte: cooldownCutoff } }],
      },
      data: {
        lastEmailedAt: now,
      },
    });

    if (claim.count === 1) {
      void prisma.user
        .findUnique({
          where: { id: params.recipientUserId },
          select: { email: true, accountStatus: true, emailVerifiedAt: true },
        })
        .then(async (user) => {
          if (!user || user.accountStatus !== AccountStatus.ACTIVE || !user.emailVerifiedAt) {
            return;
          }
          await sendUnreadMessageEmail({
            to: user.email,
            senderName: params.senderName,
            conversationTitle: params.conversationTitle,
            messagePreview: params.messagePreview,
            conversationId: params.conversationId,
          });
        })
        .catch((error) => {
          logger.warn("Failed to dispatch unread message email", {
            userId: params.recipientUserId,
            conversationId: params.conversationId,
            message: error instanceof Error ? error.message : "Unknown error",
          });
        });
    }
  }
}

export async function listNotifications(params: {
  userId: string;
  query: ListNotificationsQuery;
}) {
  const prisma = getPrismaClient();
  const offset = (params.query.page - 1) * params.query.limit;
  const where = {
    userId: params.userId,
    ...(params.query.unreadOnly ? { isRead: false } : {}),
  };

  const [total, unreadCount, rows] = await Promise.all([
    prisma.notification.count({ where }),
    getUnreadNotificationCount(params.userId),
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: offset,
      take: params.query.limit,
    }),
  ]);

  return {
    notifications: rows.map(serializeNotification),
    unreadCount,
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function markNotificationRead(params: { userId: string; notificationId: string }) {
  const prisma = getPrismaClient();

  const existing = await prisma.notification.findFirst({
    where: { id: params.notificationId, userId: params.userId },
  });

  if (!existing) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
  }

  const updated = existing.isRead
    ? existing
    : await prisma.notification.update({
        where: { id: existing.id },
        data: {
          isRead: true,
          readAt: new Date(),
        },
      });

  const unreadCount = await getUnreadNotificationCount(params.userId);
  emitToUser(params.userId, "notification:unread_count", { unreadCount });

  return {
    notification: serializeNotification(updated),
    unreadCount,
  };
}

export async function markAllNotificationsRead(userId: string) {
  const prisma = getPrismaClient();
  const now = new Date();

  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: {
      isRead: true,
      readAt: now,
    },
  });

  emitToUser(userId, "notification:unread_count", { unreadCount: 0 });

  return {
    updatedCount: result.count,
    unreadCount: 0,
  };
}
