import {
  AccountStatus,
  JobStatus,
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

  void (async () => {
    const unreadCount = await getUnreadNotificationCount(params.userId);
    emitToUser(params.userId, "notification:new", {
      notification: serialized,
      unreadCount,
    });
    emitToUser(params.userId, "notification:unread_count", { unreadCount });

    if (params.email) {
      const emailSpec = params.email;
      const user = await prisma.user.findUnique({
        where: { id: params.userId },
        select: { email: true, accountStatus: true, emailVerifiedAt: true },
      });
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
    }
  })().catch((error) => {
    logger.warn("Failed to dispatch notification socket/email follow-up", {
      userId: params.userId,
      type: params.type,
      message: error instanceof Error ? error.message : "Unknown error",
    });
  });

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
  const shouldAttemptEmail = !isUserOnline(params.recipientUserId);

  const now = new Date();
  const dedupCutoff = new Date(now.getTime() - NOTIFICATION_DEDUP_WINDOW_MS);
  const cooldownCutoff = new Date(now.getTime() - MESSAGE_EMAIL_COOLDOWN_MS);

  const [recentUnread, emailClaim] = await Promise.all([
    !isActivelyViewing
      ? prisma.notification.findFirst({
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
        })
      : Promise.resolve(null),
    shouldAttemptEmail
      ? prisma.conversationParticipant.updateMany({
          where: {
            conversationId: params.conversationId,
            userId: params.recipientUserId,
            OR: [{ lastEmailedAt: null }, { lastEmailedAt: { lte: cooldownCutoff } }],
          },
          data: {
            lastEmailedAt: now,
          },
        })
      : Promise.resolve({ count: 0 }),
  ]);

  let persistedNotification: Notification | null = null;
  if (!isActivelyViewing) {
    const title = `Message from ${params.senderName}`;
    const body = params.messagePreview;
    const actionUrl = `/messages?conversationId=${encodeURIComponent(params.conversationId)}`;

    persistedNotification = recentUnread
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
  }

  if (persistedNotification || emailClaim.count === 1) {
    void (async () => {
      if (persistedNotification) {
        const unreadCount = await getUnreadNotificationCount(params.recipientUserId);
        const serialized = serializeNotification(persistedNotification);
        emitToUser(params.recipientUserId, "notification:new", {
          notification: serialized,
          unreadCount,
        });
        emitToUser(params.recipientUserId, "notification:unread_count", { unreadCount });
      }

      if (emailClaim.count === 1) {
        const user = await prisma.user.findUnique({
          where: { id: params.recipientUserId },
          select: { email: true, accountStatus: true, emailVerifiedAt: true },
        });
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
      }
    })().catch((error) => {
      logger.warn("Failed to dispatch unread message notification follow-up", {
        userId: params.recipientUserId,
        conversationId: params.conversationId,
        message: error instanceof Error ? error.message : "Unknown error",
      });
    });
  }
}

export async function listNotifications(params: { userId: string; query: ListNotificationsQuery }) {
  const prisma = getPrismaClient();
  const offset = (params.query.page - 1) * params.query.limit;
  const where = {
    userId: params.userId,
    ...(params.query.unreadOnly ? { isRead: false } : {}),
  };

  if (params.query.unreadOnly) {
    const [unreadCount, rows] = await Promise.all([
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
        total: unreadCount,
        page: params.query.page,
        limit: params.query.limit,
        totalPages: Math.max(1, Math.ceil(unreadCount / params.query.limit)),
        hasMore: offset + rows.length < unreadCount,
      },
    };
  }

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

export async function dispatchUpcomingDeadlineReminders(windowHours = 24): Promise<{
  processedJobs: number;
  notificationsSent: number;
}> {
  const prisma = getPrismaClient();
  const now = new Date();
  const cutoff = new Date(now.getTime() + windowHours * 60 * 60 * 1000);

  const dueJobs = await prisma.jobAgreement.findMany({
    where: {
      jobStatus: {
        in: [JobStatus.AWARDED, JobStatus.IN_PROGRESS, JobStatus.REVISION_REQUESTED],
      },
      deadlineReminderSentAt: null,
      agreedDeadline: {
        gt: now,
        lte: cutoff,
      },
    },
    select: {
      id: true,
      requesterId: true,
      providerId: true,
      agreedDeadline: true,
      assignmentRequest: { select: { title: true } },
    },
    take: 100,
  });

  let processedJobs = 0;
  let notificationsSent = 0;

  for (const job of dueJobs) {
    // Atomic claim prevents duplicate reminders across concurrent cron/scheduler runs
    const claimed = await prisma.jobAgreement.updateMany({
      where: { id: job.id, deadlineReminderSentAt: null },
      data: { deadlineReminderSentAt: now },
    });

    if (claimed.count !== 1) {
      continue;
    }

    processedJobs += 1;
    const deadlineText = job.agreedDeadline.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });

    const results = await Promise.allSettled([
      createAndDispatchNotification({
        userId: job.providerId,
        type: NotificationType.DEADLINE_REMINDER,
        title: "Upcoming job deadline (within 24h)",
        body: `Reminder: "${job.assignmentRequest.title}" is due on ${deadlineText}.`,
        actionUrl: `/jobs/${job.id}`,
        entityType: "JOB_DEADLINE",
        entityId: job.id,
      }),
      createAndDispatchNotification({
        userId: job.requesterId,
        type: NotificationType.DEADLINE_REMINDER,
        title: "Job deadline approaching",
        body: `"${job.assignmentRequest.title}" is due on ${deadlineText}.`,
        actionUrl: `/jobs/${job.id}`,
        entityType: "JOB_DEADLINE",
        entityId: job.id,
      }),
    ]);

    notificationsSent += results.filter((r) => r.status === "fulfilled").length;
  }

  return { processedJobs, notificationsSent };
}
