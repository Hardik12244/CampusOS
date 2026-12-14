import { DisputeReasonCategory } from "@campus-os/database";
import { z } from "zod";

export const disputeJobParamSchema = z.object({
  jobId: z.string().trim().min(1, "Job identifier is required"),
});

export const disputeIdParamSchema = z.object({
  disputeId: z.string().trim().min(1, "Dispute identifier is required"),
});

export const createDisputeSchema = z.object({
  reasonCategory: z
    .enum([
      DisputeReasonCategory.WORK_INCOMPLETE,
      DisputeReasonCategory.REQUIREMENTS_MISMATCH,
      DisputeReasonCategory.MAKER_NO_SHOW,
      DisputeReasonCategory.CLIENT_NO_SHOW,
      DisputeReasonCategory.NON_PAYMENT_AFTER_HANDOVER,
      DisputeReasonCategory.NON_HANDOVER,
      DisputeReasonCategory.PAYMENT_DISAGREEMENT,
      DisputeReasonCategory.OTHER,
    ])
    .default(DisputeReasonCategory.OTHER),
  reason: z
    .string()
    .trim()
    .min(10, "Describe the dispute in at least 10 characters")
    .max(1500, "Description cannot exceed 1500 characters"),
  evidenceNotes: z
    .string()
    .trim()
    .max(2000, "Evidence notes cannot exceed 2000 characters")
    .optional(),
  evidenceUrls: z.preprocess(
    (val): unknown => {
      if (typeof val === "string") {
        try {
          return JSON.parse(val) as unknown;
        } catch {
          return val ? [val] : undefined;
        }
      }
      return val;
    },
    z
      .array(z.string().trim().url("Each evidence item must be a valid URL"))
      .max(5, "Attach up to 5 reference URLs")
      .optional(),
  ),
});

export const respondDisputeSchema = z.object({
  response: z
    .string()
    .trim()
    .min(10, "Provide a response of at least 10 characters")
    .max(2000, "Response cannot exceed 2000 characters"),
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
export type RespondDisputeInput = z.infer<typeof respondDisputeSchema>;
export type CreateModerationReportInput = z.infer<typeof createModerationReportSchema>;
