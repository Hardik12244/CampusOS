import { z } from "zod";

export const myAgreementsQuerySchema = z.object({
  role: z.enum(["ALL", "REQUESTER", "PROVIDER"]).default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type MyAgreementsQuery = z.infer<typeof myAgreementsQuerySchema>;
