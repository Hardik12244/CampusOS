import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  conversationCreateRateLimiter,
  messagingSendRateLimiter,
} from "../../middleware/rateLimit.js";
import {
  createDirectConversationController,
  createProductConversationController,
  downloadMessageAttachmentController,
  ensureJobConversationController,
  getConversationDetailsController,
  getUnreadMessageCountController,
  listConversationsController,
  listMessagesController,
  markConversationReadController,
  sendMessageController,
} from "./messaging.controller.js";

const messageAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.attachmentMaxBytes,
    files: env.attachmentMaxCount,
  },
});

export const messagingRouter: Router = Router();

messagingRouter.use(requireAuth, requireVerifiedEmail);

messagingRouter.get("/unread-count", getUnreadMessageCountController);
messagingRouter.get("/conversations", listConversationsController);
messagingRouter.post(
  "/conversations/direct",
  conversationCreateRateLimiter,
  createDirectConversationController,
);
messagingRouter.post(
  "/conversations/job/:jobId",
  conversationCreateRateLimiter,
  ensureJobConversationController,
);
messagingRouter.post(
  "/conversations/product",
  conversationCreateRateLimiter,
  createProductConversationController,
);
messagingRouter.get("/conversations/:conversationId", getConversationDetailsController);
messagingRouter.get("/conversations/:conversationId/messages", listMessagesController);
messagingRouter.post(
  "/conversations/:conversationId/messages",
  messagingSendRateLimiter,
  messageAttachmentUpload.array("attachments", env.attachmentMaxCount),
  sendMessageController,
);
messagingRouter.post("/conversations/:conversationId/read", markConversationReadController);
messagingRouter.get("/attachments/:attachmentId", downloadMessageAttachmentController);
