import { z } from "zod";

export const conversationFilterTypeSchema = z.enum(["ALL", "DIRECT", "JOB", "PRODUCT"]);

export const listConversationsQuerySchema = z.object({
  type: conversationFilterTypeSchema.default("ALL"),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const createDirectConversationSchema = z.object({
  recipientUserId: z.string().trim().min(1, "Recipient user identifier is required"),
});

export const createProductConversationSchema = z.object({
  productListingId: z.string().trim().min(1, "Product listing identifier is required"),
});

export const conversationIdParamsSchema = z.object({
  conversationId: z.string().trim().min(1, "Conversation identifier is required"),
});

export const jobIdConversationParamsSchema = z.object({
  jobId: z.string().trim().min(1, "Job identifier is required"),
});

export const attachmentIdParamsSchema = z.object({
  attachmentId: z.string().trim().min(1, "Attachment identifier is required"),
});

export const listMessagesQuerySchema = z.object({
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export const sendMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .max(4000, "Messages cannot exceed 4,000 characters")
    .optional(),
});

export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
