import type { Request, Response } from "express";
import { getPrismaClient } from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import {
  adminUpdateMonetisationConfigSchema,
  adminUpdatePlanSchema,
} from "../monetisation/monetisation.schemas.js";
import {
  getAdminMonetisationDashboard,
  updateAdminMonetisationConfig,
  updateAdminPlanDefinition,
} from "../monetisation/monetisation.service.js";
import { dispatchUpcomingDeadlineReminders } from "../notifications/notifications.service.js";
import {
  generateAdminCsvExport,
  getAdminAssignmentDetails,
  getAdminDisputeDetails,
  getAdminJobDetails,
  getAdminPlatformOverview,
  getAdminUserDetails,
  issueAdminUserWarning,
  listAdminAuditLogs,
  listAdminDisputes,
  listAdminJobs,
  listAdminModerationReports,
  listAdminAssignmentRequests,
  listAdminUsers,
  moderateAdminAssignmentRequest,
  recordAdminAuditLog,
  resolveAdminDispute,
  resolveAdminModerationReport,
  updateAdminUserStatus,
} from "./admin.platform.service.js";
import {
  adminAuditLogsQuerySchema,
  adminCsvExportQuerySchema,
  adminDisputesQuerySchema,
  adminIssueWarningSchema,
  adminJobsQuerySchema,
  adminModerateRequestSchema,
  adminModerationReportsQuerySchema,
  adminRequestsQuerySchema,
  adminResolveDisputeSchema,
  adminResolveModerationReportSchema,
  adminUpdateUserStatusSchema,
  adminUsersQuerySchema,
} from "./admin.schemas.js";

function requireAdminId(req: Request): string {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  return req.auth.user.id;
}

function paramId(req: Request, key: string): string {
  const val = req.params[key];
  if (typeof val !== "string" || !val.trim()) {
    throw new AppError(400, "INVALID_PARAMETER", `${key} is required`);
  }
  return val.trim();
}

export async function getAdminOverviewController(_req: Request, res: Response): Promise<void> {
  const overview = await getAdminPlatformOverview();
  res.json(overview);
}

export async function listAdminUsersController(req: Request, res: Response): Promise<void> {
  const query = adminUsersQuerySchema.parse(req.query);
  const result = await listAdminUsers(query);
  res.json(result);
}

export async function getAdminUserDetailsController(req: Request, res: Response): Promise<void> {
  const userId = paramId(req, "userId");
  const result = await getAdminUserDetails(userId);
  res.json(result);
}

export async function updateAdminUserStatusController(req: Request, res: Response): Promise<void> {
  const adminUserId = requireAdminId(req);
  const targetUserId = paramId(req, "userId");
  const input = adminUpdateUserStatusSchema.parse(req.body);
  const result = await updateAdminUserStatus({
    adminUserId,
    targetUserId,
    input,
    ipAddress: req.ip,
  });
  res.json(result);
}

export async function listAdminJobsController(req: Request, res: Response): Promise<void> {
  const query = adminJobsQuerySchema.parse(req.query);
  const result = await listAdminJobs(query);
  res.json(result);
}

export async function getAdminJobDetailsController(req: Request, res: Response): Promise<void> {
  const jobId = paramId(req, "jobId");
  const result = await getAdminJobDetails(jobId);
  res.json(result);
}

export async function listAdminRequestsController(req: Request, res: Response): Promise<void> {
  const query = adminRequestsQuerySchema.parse(req.query);
  const result = await listAdminAssignmentRequests(query);
  res.json(result);
}

export async function getAdminRequestDetailsController(req: Request, res: Response): Promise<void> {
  const requestId = paramId(req, "requestId");
  const result = await getAdminAssignmentDetails(requestId);
  res.json(result);
}

export async function moderateAdminRequestController(req: Request, res: Response): Promise<void> {
  const adminUserId = requireAdminId(req);
  const requestId = paramId(req, "requestId");
  const input = adminModerateRequestSchema.parse(req.body);
  const result = await moderateAdminAssignmentRequest({
    adminUserId,
    requestId,
    input,
    ipAddress: req.ip,
  });
  res.json(result);
}

export async function issueAdminUserWarningController(req: Request, res: Response): Promise<void> {
  const adminUserId = requireAdminId(req);
  const targetUserId = paramId(req, "userId");
  const input = adminIssueWarningSchema.parse(req.body);
  const result = await issueAdminUserWarning({
    adminUserId,
    targetUserId,
    input,
    ipAddress: req.ip,
  });
  res.status(201).json(result);
}

export async function listAdminDisputesController(req: Request, res: Response): Promise<void> {
  const query = adminDisputesQuerySchema.parse(req.query);
  const result = await listAdminDisputes(query);
  res.json(result);
}

export async function getAdminDisputeDetailsController(req: Request, res: Response): Promise<void> {
  const disputeId = paramId(req, "disputeId");
  const result = await getAdminDisputeDetails(disputeId);
  res.json(result);
}

export async function resolveAdminDisputeController(req: Request, res: Response): Promise<void> {
  const adminUserId = requireAdminId(req);
  const disputeId = paramId(req, "disputeId");
  const input = adminResolveDisputeSchema.parse(req.body);
  const result = await resolveAdminDispute({
    adminUserId,
    disputeId,
    input,
    ipAddress: req.ip,
  });
  res.json(result);
}

export async function getAdminMonetisationController(_req: Request, res: Response): Promise<void> {
  const result = await getAdminMonetisationDashboard();
  res.json(result);
}

export async function updateAdminMonetisationConfigController(
  req: Request,
  res: Response,
): Promise<void> {
  const adminUserId = requireAdminId(req);
  const input = adminUpdateMonetisationConfigSchema.parse(req.body);
  const config = await updateAdminMonetisationConfig({
    adminUserId,
    input,
    ipAddress: req.ip,
  });
  res.json({ config });
}

export async function updateAdminPlanDefinitionController(
  req: Request,
  res: Response,
): Promise<void> {
  const adminUserId = requireAdminId(req);
  const planId = paramId(req, "planId");
  const input = adminUpdatePlanSchema.parse(req.body);
  const plan = await updateAdminPlanDefinition({
    adminUserId,
    planId,
    input,
    ipAddress: req.ip,
  });
  res.json({ plan });
}

export async function listAdminModerationReportsController(
  req: Request,
  res: Response,
): Promise<void> {
  const query = adminModerationReportsQuerySchema.parse(req.query);
  const result = await listAdminModerationReports(query);
  res.json(result);
}

export async function resolveAdminModerationReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const adminUserId = requireAdminId(req);
  const reportId = paramId(req, "reportId");
  const input = adminResolveModerationReportSchema.parse(req.body);
  const result = await resolveAdminModerationReport({
    adminUserId,
    reportId,
    input,
    ipAddress: req.ip,
  });
  res.json(result);
}

export async function listAdminAuditLogsController(req: Request, res: Response): Promise<void> {
  const query = adminAuditLogsQuerySchema.parse(req.query);
  const result = await listAdminAuditLogs(query);
  res.json(result);
}

export async function exportAdminCsvController(req: Request, res: Response): Promise<void> {
  const adminUserId = requireAdminId(req);
  const query = adminCsvExportQuerySchema.parse(req.query);
  const { filename, csv } = await generateAdminCsvExport(query);

  const prisma = getPrismaClient();
  await recordAdminAuditLog(prisma, {
    adminUserId,
    action: "CSV_EXPORT",
    targetType: "REPORT",
    targetId: query.type,
    summary: `Exported ${query.type} CSV report`,
    ipAddress: req.ip,
  }).catch(() => undefined);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

export async function triggerDeadlineRemindersController(
  req: Request,
  res: Response,
): Promise<void> {
  const adminUserId = requireAdminId(req);
  const result = await dispatchUpcomingDeadlineReminders(24);

  const prisma = getPrismaClient();
  await recordAdminAuditLog(prisma, {
    adminUserId,
    action: "DEADLINE_REMINDER_SWEEP",
    targetType: "SYSTEM",
    targetId: "deadline-reminders",
    summary: `Dispatched ${result.notificationsSent} deadline reminders for ${result.processedJobs} jobs`,
    ipAddress: req.ip,
  }).catch(() => undefined);

  res.json(result);
}
