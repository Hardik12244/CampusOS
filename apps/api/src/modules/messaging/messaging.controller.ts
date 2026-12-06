import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import {
  attachmentIdParamsSchema,
  conversationIdParamsSchema,
  createDirectConversationSchema,
  createProductConversationSchema,
  jobIdConversationParamsSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  sendMessageSchema,
} from "./messaging.schemas.js";
import {
  getConversationDetails,
  getMessageAttachmentForDownload,
  getOrCreateDirectConversation,
  getOrCreateJobConversationForParticipant,
  getOrCreateProductConversation,
  getTotalUnreadMessageCount,
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
} from "./messaging.service.js";

function extractUploadedFiles(req: Request): UploadedFileInput[] {
  if (!Array.isArray(req.files)) {
    return [];
  }
  return req.files.map((file) => ({
    buffer: file.buffer,
    originalname: file.originalname,
    mimetype: file.mimetype,
  }));
}

export async function listConversationsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const query = listConversationsQuerySchema.parse(req.query);
  const result = await listConversations({ auth: req.auth, query });
  res.json(result);
}

export async function getUnreadMessageCountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const unreadCount = await getTotalUnreadMessageCount(req.auth.user.id);
  res.json({ unreadCount });
}

export async function createDirectConversationController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const body = createDirectConversationSchema.parse(req.body);
  const conversation = await getOrCreateDirectConversation({
    auth: req.auth,
    recipientUserId: body.recipientUserId,
  });
  res.status(200).json({ conversation });
}

export async function ensureJobConversationController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { jobId } = jobIdConversationParamsSchema.parse(req.params);
  const conversation = await getOrCreateJobConversationForParticipant({
    auth: req.auth,
    jobId,
  });
  res.status(200).json({ conversation });
}

export async function createProductConversationController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const body = createProductConversationSchema.parse(req.body);
  const conversation = await getOrCreateProductConversation({
    auth: req.auth,
    productListingId: body.productListingId,
  });
  res.status(200).json({ conversation });
}

export async function getConversationDetailsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { conversationId } = conversationIdParamsSchema.parse(req.params);
  const result = await getConversationDetails({
    auth: req.auth,
    conversationId,
  });
  res.json(result);
}

export async function listMessagesController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { conversationId } = conversationIdParamsSchema.parse(req.params);
  const query = listMessagesQuerySchema.parse(req.query);
  const result = await listMessages({
    auth: req.auth,
    conversationId,
    query,
  });
  res.json(result);
}

export async function sendMessageController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { conversationId } = conversationIdParamsSchema.parse(req.params);
  const input = sendMessageSchema.parse(req.body ?? {});
  const files = extractUploadedFiles(req);

  const result = await sendMessage({
    auth: req.auth,
    conversationId,
    input,
    files,
  });
  res.status(201).json(result);
}

export async function markConversationReadController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { conversationId } = conversationIdParamsSchema.parse(req.params);
  const result = await markConversationRead({
    auth: req.auth,
    conversationId,
  });
  res.json(result);
}

export async function downloadMessageAttachmentController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { attachmentId } = attachmentIdParamsSchema.parse(req.params);
  const file = await getMessageAttachmentForDownload({
    auth: req.auth,
    attachmentId,
  });

  const safeHeaderName = file.originalFilename.replace(/["\\]/g, "_");
  const disposition = file.isImage ? "inline" : "attachment";
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", `${disposition}; filename="${safeHeaderName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(file.buffer);
}
