import { z } from "zod";

export const listCollegesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const selectCollegeSchema = z
  .object({
    collegeId: z.string().trim().min(1, "Please select a college"),
  })
  .strict();
