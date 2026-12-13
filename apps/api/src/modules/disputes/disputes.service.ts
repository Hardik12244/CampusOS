import {
  AccountStatus,
  CollegeMembershipReportStatus,
  DisputeStatus,
  JobActivityType,
  JobPaymentState,
  NotificationType,
  PaymentEventSource,
  PaymentStatus,
  PlatformRole,
  Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { postJobSystemMessage } from "../messaging/messaging.service.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import { getConfiguredPaymentModeDb, recordPaymentEvent } from "../payments/paymentState.js";
import type { CreateDisputeInput, CreateModerationReportInput } from "./disputes.schemas.js";

const DISPUTE_SELECT = {
  id: true,
  jobId: true,
  paymentOrderId: true,
  raisedById: true,
  againstUserId: true,
  collegeId: true,
  reason: true,
  evidenceNotes: true,
  evidenceUrls: true,
  status: true,
  decision: true,
  adminNotes: true,
  resolutionNote: true,
  resolvedById: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
  raisedBy: {
    select: {
      id: true,
      profile: { select: { fullName: true, username: true, profileImageUrl: true } },
    },
  },
  againstUser: {
    select: {
      id: true,
      profile: { select: { fullName: true, username: true, profileImageUrl: true } },
    },
  },
} satisfies Prisma.DisputeSelect;

export async function createJobDispute(params: {
  jobId: string;
  auth: AuthContext;
  input: CreateDisputeInput;
}) {
  const prisma = getPrismaClient();

  const job = await prisma.jobAgreement.findUnique({
    where: { id: params.jobId },
    select: {
      id: true,
      collegeId: true,
      requesterId: true,
      providerId: true,
      jobStatus: true,
      paymentState: true,
      assignmentRequest: { select: { title: true, deletedAt: true } },
      paymentOrders: {
        orderBy: [{ createdAt: "desc" }],
        select: {
          id: true,
          orderId: true,
          paymentMode: true,
          provider: true,
          status: true,
          grossAmountPaise: true,
        },
      },
    },
  });

  if (!job || job.assignmentRequest.deletedAt !== null) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const isParticipant =
    job.requesterId === params.auth.user.id || job.providerId === params.auth.user.id;
  if (!isParticipant || !hasCollegeAccess(params.auth, job.collegeId)) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const againstUserId = job.requesterId === params.auth.user.id ? job.providerId : job.requesterId;

  const activeOrder =
    job.paymentOrders.find(
      (o) =>
        o.status === PaymentStatus.PAID ||
        o.status === PaymentStatus.PARTIALLY_REFUNDED ||
        o.status === PaymentStatus.REFUNDED,
    ) ??
    job.paymentOrders[0] ??
    null;

  let disputeId = "";
  try {
    disputeId = await prisma.$transaction(async (tx) => {
      const existingActive = await tx.dispute.findFirst({
        where: {
          jobId: job.id,
          status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
        },
        select: { id: true },
      });

      if (existingActive) {
        throw new AppError(
          409,
          "DISPUTE_ALREADY_ACTIVE",
          "An active dispute is already open on this job",
        );
      }

      const created = await tx.dispute.create({
        data: {
          jobId: job.id,
          paymentOrderId: activeOrder?.id ?? null,
          raisedById: params.auth.user.id,
          againstUserId,
          collegeId: job.collegeId,
          reason: params.input.reason,
          evidenceNotes: params.input.evidenceNotes ?? null,
          evidenceUrls: params.input.evidenceUrls ?? [],
          status: DisputeStatus.OPEN,
        },
        select: { id: true },
      });

      await tx.jobAgreement.update({
        where: { id: job.id },
        data: {
          paymentState: JobPaymentState.DISPUTED,
          lastActivityAt: new Date(),
        },
      });

      await tx.jobActivity.create({
        data: {
          jobId: job.id,
          actorId: params.auth.user.id,
          type: JobActivityType.DISPUTE_OPENED,
          message: params.input.reason,
          metadata: {
            disputeId: created.id,
            againstUserId,
            paymentOrderId: activeOrder?.id ?? null,
          },
        },
      });

      await recordPaymentEvent(tx, {
        jobId: job.id,
        paymentOrderId: activeOrder?.id ?? null,
        disputeId: created.id,
        paymentMode: activeOrder?.paymentMode ?? getConfiguredPaymentModeDb(),
        provider: activeOrder?.provider,
        eventType: "DISPUTE_OPENED",
        source: PaymentEventSource.USER,
        previousState: job.paymentState,
        nextState: JobPaymentState.DISPUTED,
        amountPaise: activeOrder?.grossAmountPaise ?? null,
        actorId: params.auth.user.id,
        message: "Dispute opened — payout split/settlement paused pending administrator review",
        metadata: { reason: params.input.reason },
      });

      return created.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(
        409,
        "DISPUTE_ALREADY_ACTIVE",
        "An active dispute is already open on this job",
      );
    }
    throw error;
  }

  const dispute = await prisma.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    select: DISPUTE_SELECT,
  });

  const actorName = params.auth.profile?.fullName ?? "A participant";
  const adminUsers = await prisma.user.findMany({
    where: {
      platformRole: PlatformRole.PLATFORM_ADMIN,
      accountStatus: AccountStatus.ACTIVE,
      emailVerifiedAt: { not: null },
    },
    select: { id: true },
    take: 25,
  });

  await Promise.allSettled([
    postJobSystemMessage({
      jobId: job.id,
      collegeId: job.collegeId,
      requesterId: job.requesterId,
      providerId: job.providerId,
      body: `${actorName} opened a dispute on this job. Settlements are paused until an admin resolves it.`,
      metadata: { event: JobActivityType.DISPUTE_OPENED, disputeId: dispute.id },
    }),
    createAndDispatchNotification({
      userId: againstUserId,
      type: NotificationType.DISPUTE_OPENED,
      title: "Dispute opened on job",
      body: `${actorName} opened a dispute on "${job.assignmentRequest.title}".`,
      actionUrl: `/jobs/${job.id}`,
      entityType: "DISPUTE",
      entityId: dispute.id,
    }),
    ...adminUsers
      .filter((admin) => admin.id !== params.auth.user.id && admin.id !== againstUserId)
      .map((admin) =>
        createAndDispatchNotification({
          userId: admin.id,
          type: NotificationType.DISPUTE_OPENED,
          title: "New marketplace dispute requires review",
          body: `${actorName} raised a dispute on "${job.assignmentRequest.title}".`,
          actionUrl: `/admin?tab=disputes`,
          entityType: "DISPUTE",
          entityId: dispute.id,
        }),
      ),
  ]);

  return { dispute };
}

export async function listJobDisputes(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const job = await prisma.jobAgreement.findUnique({
    where: { id: params.jobId },
    select: {
      id: true,
      collegeId: true,
      requesterId: true,
      providerId: true,
      assignmentRequest: { select: { deletedAt: true } },
    },
  });

  if (!job || job.assignmentRequest.deletedAt !== null) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const isAdmin = params.auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  const isParticipant =
    job.requesterId === params.auth.user.id || job.providerId === params.auth.user.id;
  if (!isAdmin && (!isParticipant || !hasCollegeAccess(params.auth, job.collegeId))) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const disputes = await prisma.dispute.findMany({
    where: { jobId: job.id },
    orderBy: [{ createdAt: "desc" }],
    select: DISPUTE_SELECT,
  });

  return { disputes };
}

export async function createModerationReport(params: {
  auth: AuthContext;
  input: CreateModerationReportInput;
}) {
  const prisma = getPrismaClient();
  const activeCollege = params.auth.memberships[0];
  if (!activeCollege) {
    throw new AppError(
      403,
      "NO_COLLEGE_MEMBERSHIP",
      "A campus membership is required for this action",
    );
  }

  let targetUserId: string | null = null;
  let assignmentRequestId: string | null = null;
  let jobId: string | null = null;
  let collegeId = activeCollege.collegeId;

  if (params.input.targetType === "USER") {
    if (params.input.targetId === params.auth.user.id) {
      throw new AppError(400, "CANNOT_REPORT_SELF", "You cannot report your own account");
    }
    const targetUser = await prisma.user.findUnique({
      where: { id: params.input.targetId },
      select: { id: true },
    });
    if (!targetUser) {
      throw new AppError(404, "USER_NOT_FOUND", "Reported user not found");
    }
    targetUserId = targetUser.id;
  } else if (params.input.targetType === "ASSIGNMENT_REQUEST") {
    const reqRow = await prisma.assignmentRequest.findUnique({
      where: { id: params.input.targetId },
      select: { id: true, collegeId: true, requesterId: true, deletedAt: true },
    });
    if (!reqRow || reqRow.deletedAt !== null || !hasCollegeAccess(params.auth, reqRow.collegeId)) {
      throw new AppError(404, "REQUEST_NOT_FOUND", "Assignment request not found");
    }
    if (reqRow.requesterId === params.auth.user.id) {
      throw new AppError(400, "CANNOT_REPORT_OWN_LISTING", "Cannot report your own request");
    }
    assignmentRequestId = reqRow.id;
    targetUserId = reqRow.requesterId;
    collegeId = reqRow.collegeId;
  } else {
    const jobRow = await prisma.jobAgreement.findUnique({
      where: { id: params.input.targetId },
      select: { id: true, collegeId: true, requesterId: true, providerId: true },
    });
    if (
      !jobRow ||
      (jobRow.requesterId !== params.auth.user.id && jobRow.providerId !== params.auth.user.id)
    ) {
      throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
    }
    jobId = jobRow.id;
    targetUserId =
      jobRow.requesterId === params.auth.user.id ? jobRow.providerId : jobRow.requesterId;
    collegeId = jobRow.collegeId;
  }

  const existingOpen = await prisma.moderationReport.findFirst({
    where: {
      reporterId: params.auth.user.id,
      targetType: params.input.targetType,
      status: CollegeMembershipReportStatus.OPEN,
      ...(assignmentRequestId ? { assignmentRequestId } : {}),
      ...(jobId ? { jobId } : {}),
      ...(params.input.targetType === "USER" ? { targetUserId } : {}),
    },
    select: { id: true },
  });

  if (existingOpen) {
    throw new AppError(
      409,
      "REPORT_ALREADY_OPEN",
      "You already have an open report for this item pending review",
    );
  }

  const report = await prisma.moderationReport.create({
    data: {
      reporterId: params.auth.user.id,
      targetType: params.input.targetType,
      targetUserId,
      assignmentRequestId,
      jobId,
      collegeId,
      reason: params.input.reason,
      status: CollegeMembershipReportStatus.OPEN,
    },
  });

  return { report };
}
