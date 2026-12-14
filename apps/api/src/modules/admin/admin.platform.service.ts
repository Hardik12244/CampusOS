import {
  AccountStatus,
  AssignmentRequestStatus,
  DisputeResolutionDecision,
  DisputeStatus,
  HandoverParticipantRole,
  JobActivityType,
  JobStatus,
  NotificationType,
  type Prisma,
  getPrismaClient,
  type PrismaClient,
} from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import { postJobSystemMessage } from "../messaging/messaging.service.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import type {
  AdminAuditLogsQuery,
  AdminCsvExportQuery,
  AdminDisputesQuery,
  AdminIssueWarningInput,
  AdminJobsQuery,
  AdminModerateRequestInput,
  AdminModerationReportsQuery,
  AdminRequestsQuery,
  AdminResolveDisputeInput,
  AdminResolveModerationReportInput,
  AdminUpdateUserStatusInput,
  AdminUsersQuery,
} from "./admin.schemas.js";

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function recordAdminAuditLog(
  db: DbClient,
  params: {
    adminUserId: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
    reason?: string | null;
    metadata?: unknown;
    ipAddress?: string | null;
  },
) {
  return db.adminAuditLog.create({
    data: {
      adminUserId: params.adminUserId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      summary: params.summary,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null,
      ...(params.metadata !== undefined
        ? { metadata: JSON.parse(JSON.stringify(params.metadata)) as Prisma.InputJsonValue }
        : {}),
    },
  });
}

function buildRecentDayKeys(days = 14): string[] {
  const keys: string[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

export async function getAdminPlatformOverview() {
  const prisma = getPrismaClient();
  const windowStart = new Date();
  windowStart.setUTCHours(0, 0, 0, 0);
  windowStart.setUTCDate(windowStart.getUTCDate() - 13);

  interface OverviewCountSummaryRow {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    restrictedUsers: number;
    totalRequests: number;
    openRequests: number;
    totalBids: number;
    totalJobs: number;
    inProgressJobs: number;
    handoverScheduledJobs: number;
    awaitingConfirmationJobs: number;
    completedJobs: number;
    cancelledJobs: number;
    disputedJobs: number;
    openDisputes: number;
    resolvedDisputes: number;
    totalWarnings: number;
    totalNoShows: number;
    openModerationReports: number;
    openMembershipReports: number;
  }

  const [
    summaryRows,
    recentUsers,
    recentRequests,
    recentCompletedJobs,
    jobStatusGroups,
    monetisationConfig,
  ] = await Promise.all([
    prisma.$queryRaw<OverviewCountSummaryRow[]>`
      SELECT
        (SELECT COUNT(*)::int FROM "users" WHERE "accountStatus" <> 'DELETED'::"AccountStatus") AS "totalUsers",
        (SELECT COUNT(*)::int FROM "users" WHERE "accountStatus" = 'ACTIVE'::"AccountStatus" AND "emailVerifiedAt" IS NOT NULL) AS "activeUsers",
        (SELECT COUNT(*)::int FROM "users" WHERE "accountStatus" = 'SUSPENDED'::"AccountStatus") AS "suspendedUsers",
        (SELECT COUNT(*)::int FROM "users" WHERE "restrictedUntil" IS NOT NULL AND "restrictedUntil" > NOW()) AS "restrictedUsers",
        (SELECT COUNT(*)::int FROM "assignment_requests" WHERE "deletedAt" IS NULL) AS "totalRequests",
        (SELECT COUNT(*)::int FROM "assignment_requests" WHERE "deletedAt" IS NULL AND "status" = 'OPEN'::"AssignmentRequestStatus") AS "openRequests",
        (SELECT COUNT(*)::int FROM "bids") AS "totalBids",
        (SELECT COUNT(*)::int FROM "job_agreements") AS "totalJobs",
        (SELECT COUNT(*)::int FROM "job_agreements" WHERE "jobStatus" IN ('AWARDED'::"JobStatus", 'IN_PROGRESS'::"JobStatus", 'SUBMITTED'::"JobStatus", 'REVISION_REQUESTED'::"JobStatus")) AS "inProgressJobs",
        (SELECT COUNT(*)::int FROM "job_agreements" WHERE "jobStatus" = 'HANDOVER_SCHEDULED'::"JobStatus") AS "handoverScheduledJobs",
        (SELECT COUNT(*)::int FROM "job_agreements" WHERE "jobStatus" = 'AWAITING_MUTUAL_CONFIRMATION'::"JobStatus") AS "awaitingConfirmationJobs",
        (SELECT COUNT(*)::int FROM "job_agreements" WHERE "jobStatus" = 'COMPLETED'::"JobStatus") AS "completedJobs",
        (SELECT COUNT(*)::int FROM "job_agreements" WHERE "jobStatus" = 'CANCELLED'::"JobStatus") AS "cancelledJobs",
        (SELECT COUNT(DISTINCT "jobId")::int FROM "disputes" WHERE "status" IN ('OPEN'::"DisputeStatus", 'UNDER_REVIEW'::"DisputeStatus")) AS "disputedJobs",
        (SELECT COUNT(*)::int FROM "disputes" WHERE "status" IN ('OPEN'::"DisputeStatus", 'UNDER_REVIEW'::"DisputeStatus")) AS "openDisputes",
        (SELECT COUNT(*)::int FROM "disputes" WHERE "status" IN ('RESOLVED'::"DisputeStatus", 'DISMISSED'::"DisputeStatus")) AS "resolvedDisputes",
        (SELECT COUNT(*)::int FROM "user_warnings") AS "totalWarnings",
        (SELECT COUNT(*)::int FROM "user_no_show_records") AS "totalNoShows",
        (SELECT COUNT(*)::int FROM "moderation_reports" WHERE "status" = 'OPEN'::"CollegeMembershipReportStatus") AS "openModerationReports",
        (SELECT COUNT(*)::int FROM "college_membership_reports" WHERE "status" = 'OPEN'::"CollegeMembershipReportStatus") AS "openMembershipReports"
    `,
    prisma.user.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { createdAt: true },
    }),
    prisma.assignmentRequest.findMany({
      where: { createdAt: { gte: windowStart }, deletedAt: null },
      select: { createdAt: true },
    }),
    prisma.jobAgreement.findMany({
      where: { completedAt: { gte: windowStart } },
      select: { completedAt: true },
    }),
    prisma.jobAgreement.groupBy({
      by: ["jobStatus"],
      _count: { _all: true },
    }),
    prisma.monetisationConfig.findUnique({
      where: { id: "default" },
    }),
  ]);

  const counts = summaryRows[0] ?? {
    totalUsers: 0,
    activeUsers: 0,
    suspendedUsers: 0,
    restrictedUsers: 0,
    totalRequests: 0,
    openRequests: 0,
    totalBids: 0,
    totalJobs: 0,
    inProgressJobs: 0,
    handoverScheduledJobs: 0,
    awaitingConfirmationJobs: 0,
    completedJobs: 0,
    cancelledJobs: 0,
    disputedJobs: 0,
    openDisputes: 0,
    resolvedDisputes: 0,
    totalWarnings: 0,
    totalNoShows: 0,
    openModerationReports: 0,
    openMembershipReports: 0,
  };

  const dayKeys = buildRecentDayKeys(14);
  const regMap = new Map<string, number>(dayKeys.map((d) => [d, 0]));
  for (const u of recentUsers) {
    const k = u.createdAt.toISOString().slice(0, 10);
    if (regMap.has(k)) {
      regMap.set(k, (regMap.get(k) ?? 0) + 1);
    }
  }

  const reqMap = new Map<string, number>(dayKeys.map((d) => [d, 0]));
  for (const r of recentRequests) {
    const k = r.createdAt.toISOString().slice(0, 10);
    if (reqMap.has(k)) {
      reqMap.set(k, (reqMap.get(k) ?? 0) + 1);
    }
  }

  const compMap = new Map<string, number>(dayKeys.map((d) => [d, 0]));
  for (const c of recentCompletedJobs) {
    if (!c.completedAt) continue;
    const k = c.completedAt.toISOString().slice(0, 10);
    if (compMap.has(k)) {
      compMap.set(k, (compMap.get(k) ?? 0) + 1);
    }
  }

  return {
    trustModel: {
      settlementType: "DIRECT_UPI_OR_CASH",
      platformEscrow: false,
      disclaimer:
        "Assignments are settled directly between students via UPI or cash during in-person handover. Offline payments are self-reported and cannot be independently verified by CampusOS or administrators.",
    },
    monetisation: {
      launchModeEnabled: monetisationConfig?.launchModeEnabled ?? false,
      freeLaunchActive: !(monetisationConfig?.launchModeEnabled ?? false),
      clientRequestFeePaise: monetisationConfig?.clientRequestFeePaise ?? null,
      makerWeeklyPricePaise: monetisationConfig?.makerWeeklyPricePaise ?? null,
    },
    kpis: {
      totalUsers: counts.totalUsers,
      activeUsers: counts.activeUsers,
      suspendedUsers: counts.suspendedUsers,
      restrictedUsers: counts.restrictedUsers,
      totalRequests: counts.totalRequests,
      openRequests: counts.openRequests,
      totalBids: counts.totalBids,
      totalJobs: counts.totalJobs,
      inProgressJobs: counts.inProgressJobs,
      handoverScheduledJobs: counts.handoverScheduledJobs,
      awaitingConfirmationJobs: counts.awaitingConfirmationJobs,
      completedJobs: counts.completedJobs,
      cancelledJobs: counts.cancelledJobs,
      disputedJobs: counts.disputedJobs,
      openDisputes: counts.openDisputes,
      resolvedDisputes: counts.resolvedDisputes,
      totalWarnings: counts.totalWarnings,
      totalNoShows: counts.totalNoShows,
      openReports: counts.openModerationReports + counts.openMembershipReports,
    },
    charts: {
      registrationsOverTime: dayKeys.map((date) => ({ date, count: regMap.get(date) ?? 0 })),
      requestsOverTime: dayKeys.map((date) => ({ date, count: reqMap.get(date) ?? 0 })),
      completedJobsOverTime: dayKeys.map((date) => ({ date, count: compMap.get(date) ?? 0 })),
      jobStatusDistribution: jobStatusGroups.map((row) => ({
        status: row.jobStatus,
        count: row._count._all,
      })),
    },
  };
}

export async function listAdminUsers(query: AdminUsersQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.UserWhereInput = {
    ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
    ...(query.platformRole ? { platformRole: query.platformRole } : {}),
    ...(query.reportedOnly
      ? {
          OR: [
            { membershipReportsAgainst: { some: {} } },
            { moderationReportsAgainst: { some: {} } },
          ],
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: "insensitive" } },
            { profile: { fullName: { contains: query.search, mode: "insensitive" } } },
            { profile: { username: { contains: query.search, mode: "insensitive" } } },
            {
              memberships: {
                some: {
                  college: { name: { contains: query.search, mode: "insensitive" } },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      select: {
        id: true,
        email: true,
        accountStatus: true,
        platformRole: true,
        restrictedUntil: true,
        restrictionReason: true,
        emailVerifiedAt: true,
        createdAt: true,
        profile: {
          select: {
            fullName: true,
            username: true,
            profileImageUrl: true,
            course: true,
            branch: true,
            graduationYear: true,
          },
        },
        memberships: {
          take: 2,
          select: {
            college: { select: { id: true, name: true, shortName: true } },
            verificationStatus: true,
            status: true,
          },
        },
        _count: {
          select: {
            assignmentRequests: true,
            bids: true,
            requesterAgreements: true,
            providerAgreements: true,
            reviewsReceived: true,
            warningsReceived: true,
            noShowRecords: true,
            membershipReportsAgainst: true,
            moderationReportsAgainst: true,
          },
        },
      },
    }),
  ]);

  return {
    users: rows.map((u) => ({
      ...u,
      reportsCount: u._count.membershipReportsAgainst + u._count.moderationReportsAgainst,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAdminUserDetails(userId: string) {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      accountStatus: true,
      platformRole: true,
      restrictedUntil: true,
      restrictionReason: true,
      emailVerifiedAt: true,
      createdAt: true,
      updatedAt: true,
      profile: true,
      memberships: {
        include: { college: { select: { id: true, name: true, shortName: true, slug: true } } },
      },
      warningsReceived: {
        orderBy: [{ createdAt: "desc" }],
        take: 15,
        include: {
          issuedBy: { select: { email: true, profile: { select: { fullName: true } } } },
        },
      },
      noShowRecords: {
        orderBy: [{ createdAt: "desc" }],
        take: 15,
        include: {
          job: { select: { id: true, assignmentRequest: { select: { title: true } } } },
        },
      },
      planSubscriptions: {
        orderBy: [{ createdAt: "desc" }],
        include: {
          plan: { select: { code: true, name: true, roleScope: true, billingKind: true } },
        },
      },
      assignmentRequests: {
        orderBy: [{ createdAt: "desc" }],
        take: 15,
        select: {
          id: true,
          title: true,
          category: true,
          budgetPaise: true,
          status: true,
          createdAt: true,
        },
      },
      bids: {
        orderBy: [{ createdAt: "desc" }],
        take: 15,
        select: {
          id: true,
          proposedPricePaise: true,
          status: true,
          createdAt: true,
          assignmentRequest: { select: { id: true, title: true } },
        },
      },
      requesterAgreements: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
        select: {
          id: true,
          jobStatus: true,
          agreedPricePaise: true,
          createdAt: true,
          completedAt: true,
          assignmentRequest: { select: { title: true } },
        },
      },
      providerAgreements: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
        select: {
          id: true,
          jobStatus: true,
          agreedPricePaise: true,
          createdAt: true,
          completedAt: true,
          assignmentRequest: { select: { title: true } },
        },
      },
      reviewsReceived: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          reviewer: {
            select: { id: true, profile: { select: { fullName: true, username: true } } },
          },
        },
      },
      jobActivities: {
        orderBy: [{ createdAt: "desc" }],
        take: 15,
        select: {
          id: true,
          jobId: true,
          type: true,
          message: true,
          createdAt: true,
        },
      },
      moderationReportsAgainst: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
      },
      membershipReportsAgainst: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
      },
    },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  return { user };
}

export async function updateAdminUserStatus(params: {
  adminUserId: string;
  targetUserId: string;
  input: AdminUpdateUserStatusInput;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();

  if (params.adminUserId === params.targetUserId) {
    throw new AppError(
      400,
      "CANNOT_MODIFY_SELF",
      "Administrators cannot suspend or alter their own account status here",
    );
  }

  const existing = await prisma.user.findUnique({
    where: { id: params.targetUserId },
    select: { id: true, email: true, accountStatus: true },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  const nextStatus =
    params.input.accountStatus === "SUSPENDED" ? AccountStatus.SUSPENDED : AccountStatus.ACTIVE;

  const nextRestrictedUntil = params.input.clearRestriction
    ? null
    : params.input.restrictDays
      ? new Date(Date.now() + params.input.restrictDays * 24 * 60 * 60 * 1000)
      : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: existing.id },
      data: {
        accountStatus: nextStatus,
        ...(nextRestrictedUntil !== undefined
          ? {
              restrictedUntil: nextRestrictedUntil,
              restrictionReason: nextRestrictedUntil ? params.input.reason : null,
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        accountStatus: true,
        platformRole: true,
        restrictedUntil: true,
        restrictionReason: true,
      },
    });

    if (nextStatus === AccountStatus.SUSPENDED) {
      await tx.session.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordAdminAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: params.input.restrictDays
        ? "USER_TEMPORARILY_RESTRICTED"
        : params.input.clearRestriction
          ? "USER_RESTRICTION_CLEARED"
          : nextStatus === AccountStatus.SUSPENDED
            ? "USER_SUSPENDED"
            : "USER_REACTIVATED",
      targetType: "USER",
      targetId: existing.id,
      summary: params.input.restrictDays
        ? `Temporarily restricted ${existing.email} for ${params.input.restrictDays} days`
        : params.input.clearRestriction
          ? `Cleared temporary restriction for ${existing.email}`
          : `${nextStatus === AccountStatus.SUSPENDED ? "Suspended" : "Reactivated"} user ${existing.email}`,
      reason: params.input.reason,
      ipAddress: params.ipAddress,
    });

    return saved;
  });

  return { user: updated };
}

export async function issueAdminUserWarning(params: {
  adminUserId: string;
  targetUserId: string;
  input: AdminIssueWarningInput;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const existing = await prisma.user.findUnique({
    where: { id: params.targetUserId },
    select: { id: true, email: true },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  const warning = await prisma.$transaction(async (tx) => {
    const created = await tx.userWarning.create({
      data: {
        userId: existing.id,
        issuedById: params.adminUserId,
        reason: params.input.reason,
        severity: params.input.severity,
        jobId: params.input.jobId ?? null,
        disputeId: params.input.disputeId ?? null,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "USER_WARNING_ISSUED",
      targetType: "USER",
      targetId: existing.id,
      summary: `Issued ${params.input.severity} to ${existing.email}`,
      reason: params.input.reason,
      metadata: {
        warningId: created.id,
        jobId: params.input.jobId,
        disputeId: params.input.disputeId,
      },
      ipAddress: params.ipAddress,
    });

    return created;
  });

  await createAndDispatchNotification({
    userId: existing.id,
    type: NotificationType.WARNING_ISSUED,
    title: "Account warning issued",
    body: params.input.reason,
    actionUrl: "/settings/account",
    entityType: "USER_WARNING",
    entityId: warning.id,
  }).catch(() => undefined);

  return { warning };
}

export async function listAdminJobs(query: AdminJobsQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;
  const now = new Date();

  const where: Prisma.JobAgreementWhereInput = {
    ...(query.jobStatus ? { jobStatus: query.jobStatus } : {}),
    ...(query.filter === "IN_PROGRESS"
      ? {
          jobStatus: {
            in: [
              JobStatus.AWARDED,
              JobStatus.IN_PROGRESS,
              JobStatus.SUBMITTED,
              JobStatus.REVISION_REQUESTED,
            ],
          },
        }
      : query.filter === "COMPLETED"
        ? { jobStatus: JobStatus.COMPLETED }
        : query.filter === "CANCELLED"
          ? { jobStatus: JobStatus.CANCELLED }
          : query.filter === "DISPUTED"
            ? {
                disputes: {
                  some: { status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] } },
                },
              }
            : query.filter === "OVERDUE"
              ? {
                  jobStatus: {
                    in: [JobStatus.AWARDED, JobStatus.IN_PROGRESS, JobStatus.REVISION_REQUESTED],
                  },
                  agreedDeadline: { lt: now },
                }
              : {}),
    ...(query.search
      ? {
          OR: [
            { id: { contains: query.search, mode: "insensitive" } },
            { assignmentRequest: { title: { contains: query.search, mode: "insensitive" } } },
            { requester: { email: { contains: query.search, mode: "insensitive" } } },
            { provider: { email: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.jobAgreement.count({ where }),
    prisma.jobAgreement.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ lastActivityAt: "desc" }],
      select: {
        id: true,
        jobStatus: true,
        agreedPricePaise: true,
        agreedDeadline: true,
        handoverMethod: true,
        handoverLocation: true,
        handoverScheduledAt: true,
        createdAt: true,
        lastActivityAt: true,
        assignmentRequest: { select: { id: true, title: true, category: true, status: true } },
        college: { select: { id: true, name: true, shortName: true } },
        requester: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        provider: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        _count: { select: { submissions: true, disputes: true, handoverConfirmations: true } },
      },
    }),
  ]);

  return {
    jobs: rows.map((row) => ({
      ...row,
      isOverdue:
        row.agreedDeadline < now &&
        row.jobStatus !== JobStatus.COMPLETED &&
        row.jobStatus !== JobStatus.CANCELLED &&
        row.jobStatus !== JobStatus.SUBMITTED,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function listAdminAssignmentRequests(query: AdminRequestsQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.AssignmentRequestWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { requester: { email: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.assignmentRequest.count({ where }),
    prisma.assignmentRequest.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      select: {
        id: true,
        title: true,
        category: true,
        budgetPaise: true,
        deadline: true,
        status: true,
        deletedAt: true,
        moderatedAt: true,
        moderationReason: true,
        createdAt: true,
        college: { select: { id: true, name: true, shortName: true } },
        requester: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        _count: { select: { bids: true, attachments: true, moderationReports: true } },
      },
    }),
  ]);

  return {
    requests: rows,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAdminAssignmentDetails(requestId: string) {
  const prisma = getPrismaClient();
  const request = await prisma.assignmentRequest.findUnique({
    where: { id: requestId },
    include: {
      college: { select: { id: true, name: true, shortName: true } },
      requester: {
        select: { id: true, email: true, profile: { select: { fullName: true, username: true } } },
      },
      attachments: true,
      bids: {
        orderBy: [{ createdAt: "desc" }],
        include: {
          provider: {
            select: {
              id: true,
              email: true,
              profile: { select: { fullName: true, username: true } },
            },
          },
        },
      },
      agreement: {
        select: { id: true, jobStatus: true },
      },
    },
  });

  if (!request) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  return { request };
}

export async function getAdminJobDetails(jobId: string) {
  const prisma = getPrismaClient();
  const job = await prisma.jobAgreement.findUnique({
    where: { id: jobId },
    include: {
      college: { select: { id: true, name: true, shortName: true } },
      assignmentRequest: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          status: true,
          deletedAt: true,
          moderatedAt: true,
          moderationReason: true,
        },
      },
      requester: {
        select: {
          id: true,
          email: true,
          accountStatus: true,
          profile: { select: { fullName: true, username: true } },
        },
      },
      provider: {
        select: {
          id: true,
          email: true,
          accountStatus: true,
          profile: { select: { fullName: true, username: true } },
        },
      },
      submissions: {
        orderBy: [{ versionNumber: "desc" }],
        include: { attachments: true },
      },
      amendments: {
        orderBy: [{ createdAt: "desc" }],
      },
      handoverConfirmations: {
        orderBy: [{ createdAt: "asc" }],
        include: {
          user: { select: { id: true, email: true, profile: { select: { fullName: true } } } },
        },
      },
      activities: { orderBy: [{ createdAt: "desc" }], take: 50 },
      disputes: {
        orderBy: [{ createdAt: "desc" }],
        include: { evidenceAttachments: true },
      },
      conversation: {
        select: {
          id: true,
          lastMessageAt: true,
          messages: {
            orderBy: [{ createdAt: "desc" }],
            take: 40,
            select: {
              id: true,
              senderId: true,
              type: true,
              body: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!job) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  return { job };
}

export async function moderateAdminAssignmentRequest(params: {
  adminUserId: string;
  requestId: string;
  input: AdminModerateRequestInput;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const existing = await prisma.assignmentRequest.findUnique({
    where: { id: params.requestId },
    select: { id: true, title: true, status: true, requesterId: true },
  });

  if (!existing) {
    throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const nextData: Prisma.AssignmentRequestUpdateInput =
      params.input.action === "RESTORE"
        ? {
            status: AssignmentRequestStatus.OPEN,
            deletedAt: null,
            moderatedAt: now,
            moderationReason: params.input.reason,
          }
        : params.input.action === "REMOVE"
          ? {
              status:
                existing.status === AssignmentRequestStatus.AWARDED
                  ? AssignmentRequestStatus.AWARDED
                  : AssignmentRequestStatus.DELETED,
              deletedAt: existing.status === AssignmentRequestStatus.AWARDED ? null : now,
              moderatedAt: now,
              moderationReason: params.input.reason,
            }
          : {
              status:
                existing.status === AssignmentRequestStatus.OPEN
                  ? AssignmentRequestStatus.CLOSED
                  : existing.status,
              moderatedAt: now,
              moderationReason: params.input.reason,
            };

    const saved = await tx.assignmentRequest.update({
      where: { id: existing.id },
      data: nextData,
      select: {
        id: true,
        title: true,
        status: true,
        deletedAt: true,
        moderatedAt: true,
        moderationReason: true,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: `ASSIGNMENT_${params.input.action}`,
      targetType: "ASSIGNMENT_REQUEST",
      targetId: existing.id,
      summary: `${params.input.action} assignment listing "${existing.title}"`,
      reason: params.input.reason,
      ipAddress: params.ipAddress,
    });

    return saved;
  });

  await createAndDispatchNotification({
    userId: existing.requesterId,
    type: NotificationType.SYSTEM_ANNOUNCEMENT,
    title: `Listing moderated: ${params.input.action.toLowerCase()}`,
    body: `An administrator updated "${existing.title}": ${params.input.reason}`,
    actionUrl: `/my-requests`,
    entityType: "ASSIGNMENT_REQUEST",
    entityId: existing.id,
  }).catch(() => undefined);

  return { request: updated };
}

export async function listAdminDisputes(query: AdminDisputesQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.DisputeWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { reason: { contains: query.search, mode: "insensitive" } },
            {
              job: {
                assignmentRequest: { title: { contains: query.search, mode: "insensitive" } },
              },
            },
            { raisedBy: { email: { contains: query.search, mode: "insensitive" } } },
            { againstUser: { email: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, disputes] = await Promise.all([
    prisma.dispute.count({ where }),
    prisma.dispute.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        job: {
          select: {
            id: true,
            jobStatus: true,
            preDisputeJobStatus: true,
            agreedPricePaise: true,
            agreedDeadline: true,
            handoverMethod: true,
            handoverLocation: true,
            handoverScheduledAt: true,
            assignmentRequest: { select: { title: true } },
            handoverConfirmations: {
              select: {
                id: true,
                userId: true,
                role: true,
                paymentMethod: true,
                agreedAmountPaise: true,
                handoverConfirmedAt: true,
                paymentConfirmedAt: true,
                note: true,
              },
            },
          },
        },
        evidenceAttachments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            uploadedById: true,
            originalFilename: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
        raisedBy: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        againstUser: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        resolvedBy: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
      },
    }),
  ]);

  return {
    disputes: disputes.map((d) => ({
      ...d,
      evidenceAttachments: d.evidenceAttachments.map((att) => ({
        ...att,
        downloadUrl: `/api/disputes/${d.id}/evidence/${att.id}`,
      })),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAdminDisputeDetails(disputeId: string) {
  const prisma = getPrismaClient();
  const dispute = await prisma.dispute.findUnique({
    where: { id: disputeId },
    include: {
      job: {
        include: {
          assignmentRequest: {
            select: { id: true, title: true, description: true, additionalInstructions: true },
          },
          amendments: { orderBy: { createdAt: "desc" } },
          handoverConfirmations: { orderBy: { createdAt: "asc" } },
          activities: { orderBy: { createdAt: "desc" }, take: 30 },
          conversation: {
            select: {
              id: true,
              messages: {
                orderBy: { createdAt: "desc" },
                take: 40,
                select: {
                  id: true,
                  senderId: true,
                  type: true,
                  body: true,
                  createdAt: true,
                  sender: { select: { profile: { select: { fullName: true, username: true } } } },
                },
              },
            },
          },
        },
      },
      evidenceAttachments: { orderBy: { createdAt: "asc" } },
      raisedBy: {
        select: { id: true, email: true, profile: { select: { fullName: true, username: true } } },
      },
      againstUser: {
        select: { id: true, email: true, profile: { select: { fullName: true, username: true } } },
      },
      warnings: true,
      noShowRecords: true,
    },
  });

  if (!dispute) {
    throw new AppError(404, "DISPUTE_NOT_FOUND", "Dispute not found");
  }

  return {
    dispute: {
      ...dispute,
      evidenceAttachments: dispute.evidenceAttachments.map((att) => ({
        ...att,
        downloadUrl: `/api/disputes/${dispute.id}/evidence/${att.id}`,
      })),
    },
    offlinePaymentNotice:
      "Offline UPI/cash payments are self-reported by participants and cannot be independently verified by CampusOS administrators.",
  };
}

export async function resolveAdminDispute(params: {
  adminUserId: string;
  disputeId: string;
  input: AdminResolveDisputeInput;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const existing = await prisma.dispute.findUnique({
    where: { id: params.disputeId },
    include: {
      job: {
        select: {
          id: true,
          collegeId: true,
          requesterId: true,
          providerId: true,
          jobStatus: true,
          preDisputeJobStatus: true,
          assignmentRequest: { select: { title: true } },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(404, "DISPUTE_NOT_FOUND", "Dispute not found");
  }

  const nextStatus = params.input.status as DisputeStatus;
  const isTerminal =
    nextStatus === DisputeStatus.RESOLVED || nextStatus === DisputeStatus.DISMISSED;

  const decision = params.input.decision
    ? params.input.decision
    : nextStatus === DisputeStatus.DISMISSED
      ? DisputeResolutionDecision.DISMISSED
      : DisputeResolutionDecision.NO_FAULT;

  const participantSet = new Set([existing.job.requesterId, existing.job.providerId]);
  if (
    params.input.issueWarningForUserId &&
    !participantSet.has(params.input.issueWarningForUserId)
  ) {
    throw new AppError(400, "INVALID_USER", "Warning target must be a participant on this job");
  }
  if (
    params.input.recordNoShowForUserId &&
    !participantSet.has(params.input.recordNoShowForUserId)
  ) {
    throw new AppError(400, "INVALID_USER", "No-show target must be a participant on this job");
  }
  if (params.input.restrictUserId && !participantSet.has(params.input.restrictUserId)) {
    throw new AppError(400, "INVALID_USER", "Restriction target must be a participant on this job");
  }
  if (params.input.suspendUserId && !participantSet.has(params.input.suspendUserId)) {
    throw new AppError(400, "INVALID_USER", "Suspension target must be a participant on this job");
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.dispute.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        decision,
        adminNotes: params.input.adminNotes ?? existing.adminNotes,
        resolutionNote: params.input.resolutionNote,
        ...(isTerminal ? { resolvedById: params.adminUserId, resolvedAt: now } : {}),
      },
    });

    if (isTerminal) {
      let nextJobStatus: JobStatus | undefined;
      if (params.input.targetJobStatus === "RESTORE_PRE_DISPUTE") {
        nextJobStatus =
          existing.job.preDisputeJobStatus &&
          existing.job.preDisputeJobStatus !== JobStatus.DISPUTED
            ? existing.job.preDisputeJobStatus
            : JobStatus.IN_PROGRESS;
      } else if (params.input.targetJobStatus) {
        nextJobStatus = params.input.targetJobStatus;
      } else if (decision === DisputeResolutionDecision.JOB_CANCELLED) {
        nextJobStatus = JobStatus.CANCELLED;
      } else if (existing.job.jobStatus === JobStatus.DISPUTED) {
        nextJobStatus =
          existing.job.preDisputeJobStatus &&
          existing.job.preDisputeJobStatus !== JobStatus.DISPUTED
            ? existing.job.preDisputeJobStatus
            : JobStatus.IN_PROGRESS;
      }

      if (nextJobStatus) {
        await tx.jobAgreement.update({
          where: { id: existing.jobId },
          data: {
            jobStatus: nextJobStatus,
            ...(nextJobStatus === JobStatus.CANCELLED ? { cancelledAt: now } : {}),
            ...(nextJobStatus === JobStatus.COMPLETED
              ? { completedAt: now, approvedById: existing.job.requesterId }
              : {}),
            lastActivityAt: now,
          },
        });
      }
    }

    if (params.input.issueWarningForUserId) {
      await tx.userWarning.create({
        data: {
          userId: params.input.issueWarningForUserId,
          issuedById: params.adminUserId,
          jobId: existing.jobId,
          disputeId: existing.id,
          reason: params.input.warningReason ?? params.input.resolutionNote,
          severity: "WARNING",
        },
      });
    }

    if (params.input.recordNoShowForUserId) {
      await tx.userNoShowRecord.create({
        data: {
          userId: params.input.recordNoShowForUserId,
          jobId: existing.jobId,
          disputeId: existing.id,
          recordedById: params.adminUserId,
          role:
            params.input.recordNoShowForUserId === existing.job.requesterId
              ? HandoverParticipantRole.REQUESTER
              : HandoverParticipantRole.PROVIDER,
          notes: params.input.noShowNotes ?? params.input.resolutionNote,
        },
      });
    }

    if (params.input.restrictUserId && params.input.restrictDays) {
      const restrictedUntil = new Date(
        now.getTime() + params.input.restrictDays * 24 * 60 * 60 * 1000,
      );
      await tx.user.update({
        where: { id: params.input.restrictUserId },
        data: {
          restrictedUntil,
          restrictionReason: params.input.restrictionReason ?? params.input.resolutionNote,
        },
      });
    }

    if (params.input.suspendUserId) {
      await tx.user.update({
        where: { id: params.input.suspendUserId },
        data: { accountStatus: AccountStatus.SUSPENDED },
      });
      await tx.session.updateMany({
        where: { userId: params.input.suspendUserId, revokedAt: null },
        data: { revokedAt: now },
      });
    }

    await tx.jobActivity.create({
      data: {
        jobId: existing.jobId,
        actorId: params.adminUserId,
        type: JobActivityType.DISPUTE_RESOLVED,
        message: `Admin marked dispute ${nextStatus} (${decision}): ${params.input.resolutionNote}`,
        metadata: {
          disputeId: existing.id,
          status: nextStatus,
          decision,
          warningUserId: params.input.issueWarningForUserId ?? null,
          noShowUserId: params.input.recordNoShowForUserId ?? null,
          restrictedUserId: params.input.restrictUserId ?? null,
          suspendedUserId: params.input.suspendUserId ?? null,
        },
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: `DISPUTE_${nextStatus}`,
      targetType: "DISPUTE",
      targetId: existing.id,
      summary: `Updated dispute on "${existing.job.assignmentRequest.title}" to ${nextStatus} (${decision})`,
      reason: params.input.resolutionNote,
      metadata: {
        decision,
        jobId: existing.jobId,
        warningUserId: params.input.issueWarningForUserId ?? null,
        noShowUserId: params.input.recordNoShowForUserId ?? null,
        restrictedUserId: params.input.restrictUserId ?? null,
        suspendedUserId: params.input.suspendUserId ?? null,
      },
      ipAddress: params.ipAddress,
    });

    return saved;
  });

  await Promise.allSettled([
    postJobSystemMessage({
      jobId: existing.jobId,
      collegeId: existing.job.collegeId,
      requesterId: existing.job.requesterId,
      providerId: existing.job.providerId,
      body: `Administrator updated the job dispute to ${nextStatus} (${decision}): ${params.input.resolutionNote}`,
      metadata: { event: JobActivityType.DISPUTE_RESOLVED, disputeId: existing.id },
    }),
    createAndDispatchNotification({
      userId: existing.job.requesterId,
      type: NotificationType.DISPUTE_RESOLVED,
      title: `Dispute update: ${nextStatus.replaceAll("_", " ")}`,
      body: params.input.resolutionNote,
      actionUrl: `/jobs/${existing.jobId}`,
      entityType: "DISPUTE",
      entityId: existing.id,
    }),
    createAndDispatchNotification({
      userId: existing.job.providerId,
      type: NotificationType.DISPUTE_RESOLVED,
      title: `Dispute update: ${nextStatus.replaceAll("_", " ")}`,
      body: params.input.resolutionNote,
      actionUrl: `/jobs/${existing.jobId}`,
      entityType: "DISPUTE",
      entityId: existing.id,
    }),
    ...(params.input.issueWarningForUserId
      ? [
          createAndDispatchNotification({
            userId: params.input.issueWarningForUserId,
            type: NotificationType.WARNING_ISSUED,
            title: "Account warning issued",
            body: params.input.warningReason ?? params.input.resolutionNote,
            actionUrl: "/settings/account",
            entityType: "DISPUTE",
            entityId: existing.id,
          }),
        ]
      : []),
  ]);

  return { dispute: updated };
}

export async function listAdminModerationReports(query: AdminModerationReportsQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.ModerationReportWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
  };

  const [total, reports] = await Promise.all([
    prisma.moderationReport.count({ where }),
    prisma.moderationReport.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        reporter: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        targetUser: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        assignmentRequest: { select: { id: true, title: true, status: true } },
        job: { select: { id: true, jobStatus: true } },
        college: { select: { id: true, name: true, shortName: true } },
      },
    }),
  ]);

  return {
    reports,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function resolveAdminModerationReport(params: {
  adminUserId: string;
  reportId: string;
  input: AdminResolveModerationReportInput;
  ipAddress?: string | null;
}) {
  const prisma = getPrismaClient();
  const existing = await prisma.moderationReport.findUnique({
    where: { id: params.reportId },
  });
  if (!existing) {
    throw new AppError(404, "REPORT_NOT_FOUND", "Moderation report not found");
  }

  const now = new Date();
  const resolved = await prisma.$transaction(async (tx) => {
    if (params.input.removeAssignmentRequest && existing.assignmentRequestId) {
      await tx.assignmentRequest.updateMany({
        where: {
          id: existing.assignmentRequestId,
          status: { not: AssignmentRequestStatus.AWARDED },
        },
        data: {
          status: AssignmentRequestStatus.DELETED,
          deletedAt: now,
          moderatedAt: now,
          moderationReason: params.input.resolutionNote,
        },
      });
    }

    if (
      params.input.suspendReportedUser &&
      existing.targetUserId &&
      existing.targetUserId !== params.adminUserId
    ) {
      await tx.user.update({
        where: { id: existing.targetUserId },
        data: { accountStatus: AccountStatus.SUSPENDED },
      });
      await tx.session.updateMany({
        where: { userId: existing.targetUserId, revokedAt: null },
        data: { revokedAt: now },
      });
    }

    const updated = await tx.moderationReport.update({
      where: { id: existing.id },
      data: {
        status: params.input.status,
        resolutionNote: params.input.resolutionNote,
        resolvedById: params.adminUserId,
        resolvedAt: now,
      },
    });

    await recordAdminAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: `REPORT_${params.input.status}`,
      targetType: "MODERATION_REPORT",
      targetId: existing.id,
      summary: `Resolved moderation report (${existing.targetType})`,
      reason: params.input.resolutionNote,
      ipAddress: params.ipAddress,
    });

    return updated;
  });

  return { report: resolved };
}

export async function listAdminAuditLogs(query: AdminAuditLogsQuery) {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.AdminAuditLogWhereInput = {
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
  };

  const [total, logs] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        adminUser: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
      },
    }),
  ]);

  return {
    logs,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

function escapeCsvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ""
      : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : value instanceof Date
          ? value.toISOString()
          : JSON.stringify(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replaceAll('"', '""')}"`;
}

function rowsToCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export async function generateAdminCsvExport(query: AdminCsvExportQuery): Promise<{
  filename: string;
  csv: string;
}> {
  const prisma = getPrismaClient();
  const stamp = new Date().toISOString().slice(0, 10);

  if (query.type === "users") {
    const rows = await prisma.user.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: { profile: { select: { fullName: true, username: true } } },
    });
    return {
      filename: `campusos-users-${stamp}.csv`,
      csv: rowsToCsv(
        [
          "id",
          "email",
          "fullName",
          "username",
          "accountStatus",
          "platformRole",
          "restrictedUntil",
          "emailVerifiedAt",
          "createdAt",
        ],
        rows.map((u) => [
          u.id,
          u.email,
          u.profile?.fullName ?? "",
          u.profile?.username ?? "",
          u.accountStatus,
          u.platformRole,
          u.restrictedUntil?.toISOString() ?? "",
          u.emailVerifiedAt?.toISOString() ?? "",
          u.createdAt.toISOString(),
        ]),
      ),
    };
  }

  if (query.type === "jobs") {
    const rows = await prisma.jobAgreement.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: {
        assignmentRequest: { select: { title: true } },
        requester: { select: { email: true } },
        provider: { select: { email: true } },
      },
    });
    return {
      filename: `campusos-jobs-${stamp}.csv`,
      csv: rowsToCsv(
        [
          "jobId",
          "title",
          "jobStatus",
          "handoverMethod",
          "handoverLocation",
          "agreedPricePaise",
          "agreedDeadline",
          "requesterEmail",
          "providerEmail",
          "createdAt",
        ],
        rows.map((j) => [
          j.id,
          j.assignmentRequest.title,
          j.jobStatus,
          j.handoverMethod ?? "",
          j.handoverLocation ?? "",
          j.agreedPricePaise,
          j.agreedDeadline.toISOString(),
          j.requester.email,
          j.provider.email,
          j.createdAt.toISOString(),
        ]),
      ),
    };
  }

  if (query.type === "disputes") {
    const rows = await prisma.dispute.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: {
        raisedBy: { select: { email: true } },
        againstUser: { select: { email: true } },
      },
    });
    return {
      filename: `campusos-disputes-${stamp}.csv`,
      csv: rowsToCsv(
        [
          "disputeId",
          "jobId",
          "reasonCategory",
          "status",
          "decision",
          "raisedBy",
          "againstUser",
          "reason",
          "respondentResponse",
          "resolutionNote",
          "createdAt",
        ],
        rows.map((d) => [
          d.id,
          d.jobId,
          d.reasonCategory,
          d.status,
          d.decision ?? "",
          d.raisedBy.email,
          d.againstUser.email,
          d.reason,
          d.respondentResponse ?? "",
          d.resolutionNote ?? "",
          d.createdAt.toISOString(),
        ]),
      ),
    };
  }

  if (query.type === "warnings") {
    const rows = await prisma.userWarning.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: {
        user: { select: { email: true } },
        issuedBy: { select: { email: true } },
      },
    });
    return {
      filename: `campusos-warnings-${stamp}.csv`,
      csv: rowsToCsv(
        [
          "warningId",
          "userEmail",
          "issuedByEmail",
          "severity",
          "jobId",
          "disputeId",
          "reason",
          "createdAt",
        ],
        rows.map((w) => [
          w.id,
          w.user.email,
          w.issuedBy.email,
          w.severity,
          w.jobId ?? "",
          w.disputeId ?? "",
          w.reason,
          w.createdAt.toISOString(),
        ]),
      ),
    };
  }

  if (query.type === "no-shows") {
    const rows = await prisma.userNoShowRecord.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: {
        user: { select: { email: true } },
        recordedBy: { select: { email: true } },
      },
    });
    return {
      filename: `campusos-no-shows-${stamp}.csv`,
      csv: rowsToCsv(
        ["recordId", "userEmail", "role", "jobId", "disputeId", "recordedBy", "notes", "createdAt"],
        rows.map((n) => [
          n.id,
          n.user.email,
          n.role,
          n.jobId,
          n.disputeId ?? "",
          n.recordedBy.email,
          n.notes,
          n.createdAt.toISOString(),
        ]),
      ),
    };
  }

  const auditRows = await prisma.adminAuditLog.findMany({
    orderBy: [{ createdAt: "desc" }],
    take: 2000,
    include: { adminUser: { select: { email: true } } },
  });
  return {
    filename: `campusos-audit-logs-${stamp}.csv`,
    csv: rowsToCsv(
      ["id", "adminEmail", "action", "targetType", "targetId", "summary", "reason", "createdAt"],
      auditRows.map((a) => [
        a.id,
        a.adminUser.email,
        a.action,
        a.targetType,
        a.targetId,
        a.summary,
        a.reason ?? "",
        a.createdAt.toISOString(),
      ]),
    ),
  };
}
