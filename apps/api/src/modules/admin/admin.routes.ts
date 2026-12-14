import {
  CollegeMembershipReportStatus,
  CollegeMembershipStatus,
  CollegeVerificationStatus,
  getPrismaClient,
} from "@campus-os/database";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  requireAuth,
  requireCollegeAdmin,
  requirePlatformAdmin,
  requireVerifiedEmail,
} from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  exportAdminCsvController,
  getAdminDisputeDetailsController,
  getAdminJobDetailsController,
  getAdminMonetisationController,
  getAdminOverviewController,
  getAdminRequestDetailsController,
  getAdminUserDetailsController,
  issueAdminUserWarningController,
  listAdminAuditLogsController,
  listAdminDisputesController,
  listAdminJobsController,
  listAdminModerationReportsController,
  listAdminRequestsController,
  listAdminUsersController,
  moderateAdminRequestController,
  resolveAdminDisputeController,
  resolveAdminModerationReportController,
  triggerDeadlineRemindersController,
  updateAdminMonetisationConfigController,
  updateAdminPlanDefinitionController,
  updateAdminUserStatusController,
} from "./admin.platform.controller.js";

const reviewMembershipSchema = z
  .object({
    status: z.enum([CollegeMembershipStatus.ACTIVE, CollegeMembershipStatus.REMOVED]).optional(),
    verificationStatus: z
      .enum([CollegeVerificationStatus.VERIFIED, CollegeVerificationStatus.REJECTED])
      .optional(),
    removalReason: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.status || data.verificationStatus), {
    message: "Provide status or verificationStatus to update",
  });

const removeMembershipBodySchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict()
  .optional();

const resolveReportSchema = z
  .object({
    status: z.enum([
      CollegeMembershipReportStatus.REVIEWED,
      CollegeMembershipReportStatus.DISMISSED,
    ]),
    resolutionNote: z.string().trim().max(300).optional(),
    removeMembership: z.boolean().optional(),
  })
  .strict();

export const adminRouter: Router = Router();

const platformAdminRouter: Router = Router();
platformAdminRouter.use(requireAuth, requireVerifiedEmail, requirePlatformAdmin);

platformAdminRouter.get("/overview", getAdminOverviewController);
platformAdminRouter.get("/users", listAdminUsersController);
platformAdminRouter.get("/users/:userId", getAdminUserDetailsController);
platformAdminRouter.patch("/users/:userId/status", updateAdminUserStatusController);
platformAdminRouter.post("/users/:userId/warnings", issueAdminUserWarningController);
platformAdminRouter.get("/jobs", listAdminJobsController);
platformAdminRouter.get("/jobs/:jobId", getAdminJobDetailsController);
platformAdminRouter.get("/assignments", listAdminRequestsController);
platformAdminRouter.get("/assignments/:requestId", getAdminRequestDetailsController);
platformAdminRouter.patch("/assignments/:requestId/moderate", moderateAdminRequestController);
platformAdminRouter.get("/disputes", listAdminDisputesController);
platformAdminRouter.get("/disputes/:disputeId", getAdminDisputeDetailsController);
platformAdminRouter.patch("/disputes/:disputeId/resolve", resolveAdminDisputeController);
platformAdminRouter.get("/reports", listAdminModerationReportsController);
platformAdminRouter.patch("/reports/:reportId", resolveAdminModerationReportController);
platformAdminRouter.get("/monetisation", getAdminMonetisationController);
platformAdminRouter.patch("/monetisation/config", updateAdminMonetisationConfigController);
platformAdminRouter.patch("/monetisation/plans/:planId", updateAdminPlanDefinitionController);
platformAdminRouter.get("/audit-logs", listAdminAuditLogsController);
platformAdminRouter.get("/export", exportAdminCsvController);
platformAdminRouter.post("/notifications/deadline-reminders", triggerDeadlineRemindersController);

adminRouter.use("/platform", platformAdminRouter);

adminRouter.get(
  "/colleges/:collegeId/memberships",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const prisma = getPrismaClient();

    const memberships = await prisma.collegeMembership.findMany({
      where: { collegeId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        collegeId: true,
        role: true,
        status: true,
        source: true,
        verificationStatus: true,
        verifiedAt: true,
        removedAt: true,
        removalReason: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            emailVerifiedAt: true,
            profile: {
              select: {
                fullName: true,
                username: true,
                course: true,
                branch: true,
                graduationYear: true,
              },
            },
          },
        },
      },
    });

    res.status(200).json({ memberships });
  },
);

adminRouter.patch(
  "/colleges/:collegeId/memberships/:membershipId",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const membershipId = typeof req.params.membershipId === "string" ? req.params.membershipId : "";
    const input = reviewMembershipSchema.parse(req.body);
    const prisma = getPrismaClient();

    const existing = await prisma.collegeMembership.findFirst({
      where: { id: membershipId, collegeId },
    });

    if (!existing) {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "College membership not found");
    }

    const nextStatus =
      input.status ??
      (input.verificationStatus === CollegeVerificationStatus.REJECTED
        ? CollegeMembershipStatus.REMOVED
        : input.verificationStatus === CollegeVerificationStatus.VERIFIED
          ? CollegeMembershipStatus.ACTIVE
          : existing.status);

    const now = new Date();
    const updated = await prisma.collegeMembership.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        removedAt: nextStatus === CollegeMembershipStatus.REMOVED ? now : null,
        removalReason:
          nextStatus === CollegeMembershipStatus.REMOVED
            ? (input.removalReason ?? existing.removalReason ?? "Removed by administrator")
            : null,
        ...(input.verificationStatus
          ? {
              verificationStatus: input.verificationStatus,
              verifiedAt:
                input.verificationStatus === CollegeVerificationStatus.VERIFIED ? now : null,
            }
          : {}),
      },
      select: {
        id: true,
        collegeId: true,
        role: true,
        status: true,
        source: true,
        verificationStatus: true,
        verifiedAt: true,
        removedAt: true,
        removalReason: true,
      },
    });

    res.status(200).json({ membership: updated });
  },
);

adminRouter.delete(
  "/colleges/:collegeId/memberships/:membershipId",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const membershipId = typeof req.params.membershipId === "string" ? req.params.membershipId : "";
    const body = removeMembershipBodySchema.parse(req.body);
    const prisma = getPrismaClient();

    const existing = await prisma.collegeMembership.findFirst({
      where: { id: membershipId, collegeId },
    });

    if (!existing) {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "College membership not found");
    }

    if (existing.userId === req.auth?.user.id) {
      throw new AppError(
        400,
        "CANNOT_REMOVE_SELF",
        "Administrators cannot remove their own membership",
      );
    }

    const updated = await prisma.collegeMembership.update({
      where: { id: existing.id },
      data: {
        status: CollegeMembershipStatus.REMOVED,
        removedAt: new Date(),
        removalReason: body?.reason ?? "Removed by college administrator",
      },
      select: {
        id: true,
        collegeId: true,
        role: true,
        status: true,
        removedAt: true,
        removalReason: true,
      },
    });

    res.status(200).json({ membership: updated });
  },
);

adminRouter.get(
  "/colleges/:collegeId/membership-reports",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const prisma = getPrismaClient();

    const reports = await prisma.collegeMembershipReport.findMany({
      where: { collegeId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        collegeId: true,
        reason: true,
        status: true,
        resolutionNote: true,
        resolvedAt: true,
        createdAt: true,
        reporter: {
          select: {
            id: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        reportedUser: {
          select: {
            id: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
      },
    });

    res.status(200).json({ reports });
  },
);

adminRouter.patch(
  "/colleges/:collegeId/membership-reports/:reportId",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const reportId = typeof req.params.reportId === "string" ? req.params.reportId : "";
    const input = resolveReportSchema.parse(req.body);
    const prisma = getPrismaClient();

    const existing = await prisma.collegeMembershipReport.findFirst({
      where: { id: reportId, collegeId },
    });

    if (!existing) {
      throw new AppError(404, "REPORT_NOT_FOUND", "Membership report not found");
    }

    const now = new Date();
    const resolved = await prisma.$transaction(async (tx) => {
      if (input.removeMembership) {
        await tx.collegeMembership.updateMany({
          where: {
            userId: existing.reportedUserId,
            collegeId,
            status: CollegeMembershipStatus.ACTIVE,
          },
          data: {
            status: CollegeMembershipStatus.REMOVED,
            removedAt: now,
            removalReason: input.resolutionNote ?? "Removed after membership report review",
          },
        });
      }

      return tx.collegeMembershipReport.update({
        where: { id: existing.id },
        data: {
          status: input.status,
          resolutionNote: input.resolutionNote ?? null,
          resolvedByUserId: req.auth!.user.id,
          resolvedAt: now,
        },
        select: {
          id: true,
          collegeId: true,
          reportedUserId: true,
          status: true,
          resolutionNote: true,
          resolvedAt: true,
        },
      });
    });

    res.status(200).json({ report: resolved });
  },
);
