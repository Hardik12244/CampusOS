import { DisputeResolutionDecision, DisputeStatus, JobStatus } from "@campus-os/database";
import { z } from "zod";

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};

export const adminUsersQuerySchema = z.object({
  ...paginationSchema,
  search: z.string().trim().max(120).optional(),
  accountStatus: z.enum(["ACTIVE", "SUSPENDED", "DELETED"]).optional(),
  platformRole: z.enum(["USER", "PLATFORM_ADMIN"]).optional(),
  reportedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const adminUpdateUserStatusSchema = z.object({
  accountStatus: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().min(5, "Provide an audit reason (min 5 characters)").max(400),
  restrictDays: z.coerce.number().int().min(1).max(90).optional(),
  clearRestriction: z.boolean().optional(),
});

export const adminIssueWarningSchema = z.object({
  reason: z.string().trim().min(5, "Provide a warning reason (min 5 characters)").max(600),
  severity: z.enum(["WARNING", "FINAL_WARNING"]).default("WARNING"),
  jobId: z.string().trim().min(1).optional(),
  disputeId: z.string().trim().min(1).optional(),
});

export const adminJobsQuerySchema = z.object({
  ...paginationSchema,
  search: z.string().trim().max(120).optional(),
  filter: z
    .enum(["ALL", "OVERDUE", "IN_PROGRESS", "COMPLETED", "CANCELLED", "DISPUTED"])
    .optional(),
  jobStatus: z
    .enum([
      JobStatus.AWARDED,
      JobStatus.IN_PROGRESS,
      JobStatus.SUBMITTED,
      JobStatus.REVISION_REQUESTED,
      JobStatus.HANDOVER_SCHEDULED,
      JobStatus.AWAITING_MUTUAL_CONFIRMATION,
      JobStatus.COMPLETED,
      JobStatus.DISPUTED,
      JobStatus.CANCELLED,
    ])
    .optional(),
});

export const adminRequestsQuerySchema = z.object({
  ...paginationSchema,
  search: z.string().trim().max(120).optional(),
  status: z.enum(["OPEN", "AWARDED", "CLOSED", "CANCELLED", "DELETED"]).optional(),
});

export const adminModerateRequestSchema = z.object({
  action: z.enum(["CLOSE", "REMOVE", "RESTORE"]),
  reason: z.string().trim().min(5, "Provide a moderation reason (min 5 characters)").max(400),
});

export const adminDisputesQuerySchema = z.object({
  ...paginationSchema,
  status: z
    .enum([
      DisputeStatus.OPEN,
      DisputeStatus.UNDER_REVIEW,
      DisputeStatus.RESOLVED,
      DisputeStatus.DISMISSED,
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminResolveDisputeSchema = z.object({
  status: z.enum([DisputeStatus.UNDER_REVIEW, DisputeStatus.RESOLVED, DisputeStatus.DISMISSED]),
  decision: z
    .enum([
      DisputeResolutionDecision.NO_FAULT,
      DisputeResolutionDecision.MAKER_AT_FAULT,
      DisputeResolutionDecision.CLIENT_AT_FAULT,
      DisputeResolutionDecision.MUTUAL_SETTLEMENT,
      DisputeResolutionDecision.JOB_CANCELLED,
      DisputeResolutionDecision.DISMISSED,
    ])
    .optional(),
  targetJobStatus: z
    .enum([
      "RESTORE_PRE_DISPUTE",
      JobStatus.CANCELLED,
      JobStatus.COMPLETED,
      JobStatus.HANDOVER_SCHEDULED,
      JobStatus.IN_PROGRESS,
    ])
    .optional(),
  adminNotes: z.string().trim().max(1500).optional(),
  resolutionNote: z
    .string()
    .trim()
    .min(5, "Provide resolution details (min 5 characters)")
    .max(1000),
  issueWarningForUserId: z.string().trim().min(1).optional(),
  warningReason: z.string().trim().min(5).max(600).optional(),
  recordNoShowForUserId: z.string().trim().min(1).optional(),
  noShowNotes: z.string().trim().min(5).max(600).optional(),
  restrictUserId: z.string().trim().min(1).optional(),
  restrictDays: z.coerce.number().int().min(1).max(90).optional(),
  restrictionReason: z.string().trim().min(5).max(400).optional(),
  suspendUserId: z.string().trim().min(1).optional(),
});

export const adminModerationReportsQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(["OPEN", "REVIEWED", "DISMISSED"]).optional(),
  targetType: z.enum(["USER", "ASSIGNMENT_REQUEST", "JOB"]).optional(),
});

export const adminResolveModerationReportSchema = z.object({
  status: z.enum(["REVIEWED", "DISMISSED"]),
  resolutionNote: z.string().trim().min(3).max(500),
  removeAssignmentRequest: z.boolean().optional(),
  suspendReportedUser: z.boolean().optional(),
});

export const adminAuditLogsQuerySchema = z.object({
  ...paginationSchema,
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(80).optional(),
});

export const adminCsvExportQuerySchema = z.object({
  type: z.enum(["users", "jobs", "disputes", "warnings", "no-shows", "audit-logs"]),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminUpdateUserStatusInput = z.infer<typeof adminUpdateUserStatusSchema>;
export type AdminIssueWarningInput = z.infer<typeof adminIssueWarningSchema>;
export type AdminJobsQuery = z.infer<typeof adminJobsQuerySchema>;
export type AdminRequestsQuery = z.infer<typeof adminRequestsQuerySchema>;
export type AdminModerateRequestInput = z.infer<typeof adminModerateRequestSchema>;
export type AdminDisputesQuery = z.infer<typeof adminDisputesQuerySchema>;
export type AdminResolveDisputeInput = z.infer<typeof adminResolveDisputeSchema>;
export type AdminModerationReportsQuery = z.infer<typeof adminModerationReportsQuerySchema>;
export type AdminResolveModerationReportInput = z.infer<typeof adminResolveModerationReportSchema>;
export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;
export type AdminCsvExportQuery = z.infer<typeof adminCsvExportQuerySchema>;
