import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from "./notifications.schemas.js";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications.service.js";

export async function listNotificationsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const query = listNotificationsQuerySchema.parse(req.query);
  const data = await listNotifications({ userId: req.auth.user.id, query });
  res.json(data);
}

export async function getUnreadNotificationCountController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const unreadCount = await getUnreadNotificationCount(req.auth.user.id);
  res.json({ unreadCount });
}

export async function markNotificationReadController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { id } = notificationIdParamsSchema.parse(req.params);
  const data = await markNotificationRead({
    userId: req.auth.user.id,
    notificationId: id,
  });
  res.json(data);
}

export async function markAllNotificationsReadController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const data = await markAllNotificationsRead(req.auth.user.id);
  res.json(data);
}
