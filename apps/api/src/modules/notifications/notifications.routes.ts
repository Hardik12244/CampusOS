import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  getUnreadNotificationCountController,
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from "./notifications.controller.js";

export const notificationsRouter: Router = Router();

notificationsRouter.use(requireAuth, requireVerifiedEmail);

notificationsRouter.get("/", listNotificationsController);
notificationsRouter.get("/unread-count", getUnreadNotificationCountController);
notificationsRouter.patch("/:id/read", markNotificationReadController);
notificationsRouter.post("/read-all", markAllNotificationsReadController);
