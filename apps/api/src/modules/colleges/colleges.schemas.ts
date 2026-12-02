import { z } from "zod";

export const listCollegesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
});

export const selectCollegeSchema = z
  .object({
    collegeId: z.string().trim().min(1, "Please select a college"),
  })
  .strict();
