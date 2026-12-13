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
});

export const adminJobsQuerySchema = z.object({
  ...paginationSchema,
  search: z.string().trim().max(120).optional(),
  filter: z
    .enum(["ALL", "OVERDUE", "IN_PROGRESS", "COMPLETED", "CANCELLED", "DISPUTED"])
    .optional(),
  jobStatus: z
    .enum(["AWARDED", "IN_PROGRESS", "SUBMITTED", "REVISION_REQUESTED", "COMPLETED", "CANCELLED"])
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

export const adminPaymentsQuerySchema = z.object({
  ...paginationSchema,
  search: z.string().trim().max(120).optional(),
  status: z
    .enum([
      "CREATED",
      "PENDING",
      "PAID",
      "FAILED",
      "CANCELLED",
      "EXPIRED",
      "PARTIALLY_REFUNDED",
      "REFUNDED",
    ])
    .optional(),
  paymentMode: z.enum(["MOCK", "CASHFREE_SANDBOX"]).optional(),
  provider: z.string().trim().max(40).optional(),
  failedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  disputedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const adminWebhooksQuerySchema = z.object({
  ...paginationSchema,
  eventType: z.string().trim().max(80).optional(),
  duplicateOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  failedOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const adminPaymentEventsQuerySchema = z.object({
  ...paginationSchema,
  paymentMode: z.enum(["MOCK", "CASHFREE_SANDBOX"]).optional(),
  eventType: z.string().trim().max(80).optional(),
  jobId: z.string().trim().max(80).optional(),
});

export const adminDisputesQuerySchema = z.object({
  ...paginationSchema,
  status: z
    .enum(["OPEN", "UNDER_REVIEW", "RESOLVED_REFUND", "RESOLVED_RELEASE", "REJECTED"])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminResolveDisputeSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "RESOLVED_REFUND", "RESOLVED_RELEASE", "REJECTED"]),
  decision: z
    .enum(["NO_ACTION", "REFUND_CLIENT", "RELEASE_TO_MAKER", "PARTIAL_SPLIT", "REJECT_DISPUTE"])
    .optional(),
  adminNotes: z.string().trim().max(1500).optional(),
  resolutionNote: z
    .string()
    .trim()
    .min(5, "Provide resolution details (min 5 characters)")
    .max(1000),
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
  type: z.enum(["payments", "users", "jobs", "disputes", "audit-logs", "refunds", "settlements"]),
  paymentMode: z.enum(["MOCK", "CASHFREE_SANDBOX"]).optional(),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminUpdateUserStatusInput = z.infer<typeof adminUpdateUserStatusSchema>;
export type AdminJobsQuery = z.infer<typeof adminJobsQuerySchema>;
export type AdminRequestsQuery = z.infer<typeof adminRequestsQuerySchema>;
export type AdminModerateRequestInput = z.infer<typeof adminModerateRequestSchema>;
export type AdminPaymentsQuery = z.infer<typeof adminPaymentsQuerySchema>;
export type AdminWebhooksQuery = z.infer<typeof adminWebhooksQuerySchema>;
export type AdminPaymentEventsQuery = z.infer<typeof adminPaymentEventsQuerySchema>;
export type AdminDisputesQuery = z.infer<typeof adminDisputesQuerySchema>;
export type AdminResolveDisputeInput = z.infer<typeof adminResolveDisputeSchema>;
export type AdminModerationReportsQuery = z.infer<typeof adminModerationReportsQuerySchema>;
export type AdminResolveModerationReportInput = z.infer<typeof adminResolveModerationReportSchema>;
export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;
export type AdminCsvExportQuery = z.infer<typeof adminCsvExportQuerySchema>;
