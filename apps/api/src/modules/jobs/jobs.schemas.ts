import { JobStatus } from "@campus-os/database";
import { z } from "zod";

export const listMyJobsQuerySchema = z.object({
  role: z.enum(["ALL", "REQUESTER", "PROVIDER"]).default("ALL"),
  status: z
    .enum([
      "ALL",
      JobStatus.AWARDED,
      JobStatus.IN_PROGRESS,
      JobStatus.SUBMITTED,
      JobStatus.REVISION_REQUESTED,
      JobStatus.COMPLETED,
      JobStatus.CANCELLED,
    ])
    .default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const submitDeliverableSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(10, "Delivery notes must be at least 10 characters")
      .max(3000, "Delivery notes must be at most 3000 characters"),
  })
  .strict();

export const listJobSubmissionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const requestRevisionSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(10, "Please explain what revisions are needed (at least 10 characters)")
      .max(2000, "Revision feedback must be at most 2000 characters"),
  })
  .strict();

export const initiateCancellationSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(10, "Cancellation reason must be at least 10 characters")
      .max(1000, "Cancellation reason must be at most 1000 characters"),
  })
  .strict();

export const listJobActivitiesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createJobReviewSchema = z
  .object({
    rating: z.coerce
      .number()
      .int("Rating must be a whole number between 1 and 5")
      .min(1, "Rating must be at least 1 star")
      .max(5, "Rating cannot exceed 5 stars"),
    comment: z
      .string()
      .trim()
      .max(1500, "Review comment must be at most 1500 characters")
      .nullable()
      .optional()
      .transform((val) => (val === "" ? null : (val ?? null))),
  })
  .strict();

export type ListMyJobsQuery = z.infer<typeof listMyJobsQuerySchema>;
export type SubmitDeliverableInput = z.infer<typeof submitDeliverableSchema>;
export type ListJobSubmissionsQuery = z.infer<typeof listJobSubmissionsQuerySchema>;
export type RequestRevisionInput = z.infer<typeof requestRevisionSchema>;
export type InitiateCancellationInput = z.infer<typeof initiateCancellationSchema>;
export type ListJobActivitiesQuery = z.infer<typeof listJobActivitiesQuerySchema>;
export type CreateJobReviewInput = z.infer<typeof createJobReviewSchema>;
