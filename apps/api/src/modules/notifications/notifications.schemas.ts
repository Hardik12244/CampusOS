import { z } from "zod";

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export const notificationIdParamsSchema = z.object({
  id: z.string().trim().min(1, "Notification identifier is required"),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
