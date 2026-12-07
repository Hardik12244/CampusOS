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

export const reportMembershipSchema = z
  .object({
    reportedUserId: z.string().trim().min(1, "Reported user identifier is required"),
    collegeId: z.string().trim().min(1, "College identifier is required"),
    reason: z
      .string()
      .trim()
      .min(5, "Please provide a brief reason (at least 5 characters)")
      .max(500, "Reason must be at most 500 characters"),
  })
  .strict();
