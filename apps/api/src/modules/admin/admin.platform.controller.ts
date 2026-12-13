import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import { dispatchUpcomingDeadlineReminders } from "../notifications/notifications.service.js";
import { mockOrderSimulationSchema, orderIdParamSchema } from "../payments/payments.schemas.js";
import { simulateMockOrderAction } from "../payments/payments.service.js";
import {
  generateAdminCsvExport,
  getAdminAssignmentDetails,
  getAdminJobDetails,
  getAdminPlatformOverview,
  getAdminUserDetails,
  listAdminAuditLogs,
  listAdminDisputes,
  listAdminJobs,
  listAdminModerationReports,
  listAdminPaymentEvents,
  listAdminPayments,
  listAdminAssignmentRequests,
  listAdminUsers,
  listAdminWebhookEvents,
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
  adminJobsQuerySchema,
  adminModerateRequestSchema,
  adminModerationReportsQuerySchema,
  adminPaymentEventsQuerySchema,
  adminPaymentsQuerySchema,
  adminRequestsQuerySchema,
  adminResolveDisputeSchema,
  adminResolveModerationReportSchema,
  adminUpdateUserStatusSchema,
  adminUsersQuerySchema,
  adminWebhooksQuerySchema,
} from "./admin.schemas.js";
import { getPrismaClient } from "@campus-os/database";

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

export async function listAdminPaymentsController(req: Request, res: Response): Promise<void> {
  const query = adminPaymentsQuerySchema.parse(req.query);
  const result = await listAdminPayments(query);
  res.json(result);
}

export async function listAdminWebhooksController(req: Request, res: Response): Promise<void> {
  const query = adminWebhooksQuerySchema.parse(req.query);
  const result = await listAdminWebhookEvents(query);
  res.json(result);
}

export async function listAdminPaymentEventsController(req: Request, res: Response): Promise<void> {
  const query = adminPaymentEventsQuerySchema.parse(req.query);
  const result = await listAdminPaymentEvents(query);
  res.json(result);
}

export async function adminSimulateMockOrderController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const { orderId } = orderIdParamSchema.parse(req.params);
  const input = mockOrderSimulationSchema.parse(req.body);
  const result = await simulateMockOrderAction({
    orderId,
    auth: req.auth,
    input,
    allowParticipantInDev: false,
  });

  const prisma = getPrismaClient();
  await recordAdminAuditLog(prisma, {
    adminUserId: req.auth.user.id,
    action: `ADMIN_MOCK_${input.action}`,
    targetType: "PAYMENT_ORDER",
    targetId: orderId,
    summary: `Executed DEMO simulation ${input.action} on order ${orderId}`,
    reason: input.reason ?? "Admin demo payment simulation",
    ipAddress: req.ip,
  }).catch(() => undefined);

  res.json(result);
}

export async function listAdminDisputesController(req: Request, res: Response): Promise<void> {
  const query = adminDisputesQuerySchema.parse(req.query);
  const result = await listAdminDisputes(query);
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
