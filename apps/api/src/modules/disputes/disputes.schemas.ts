import { z } from "zod";

export const disputeJobParamSchema = z.object({
  jobId: z.string().trim().min(1, "Job identifier is required"),
});

export const createDisputeSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Describe the dispute reason in at least 10 characters")
    .max(1000, "Reason cannot exceed 1000 characters"),
  evidenceNotes: z
    .string()
    .trim()
    .max(2000, "Evidence notes cannot exceed 2000 characters")
    .optional(),
  evidenceUrls: z
    .array(z.string().trim().url("Each evidence item must be a valid URL"))
    .max(5, "Attach up to 5 reference URLs")
    .optional(),
});

export const createModerationReportSchema = z.object({
  targetType: z.enum(["USER", "ASSIGNMENT_REQUEST", "JOB"]),
  targetId: z.string().trim().min(1, "Target identifier is required"),
  reason: z
    .string()
    .trim()
    .min(10, "Explain the report reason in at least 10 characters")
    .max(600, "Reason cannot exceed 600 characters"),
});

export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type CreateModerationReportInput = z.infer<typeof createModerationReportSchema>;
