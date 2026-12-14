import crypto from "node:crypto";
import {
  CollegeMembershipReportStatus,
  DisputeStatus,
  JobActivityType,
  JobStatus,
  NotificationType,
  PlatformRole,
  type Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { validateAttachmentBuffer } from "../../services/storage/imageValidation.js";
import {
  deleteStoredObject,
  readStoredObject,
  uploadDisputeEvidenceObject,
  type UploadedAttachmentMetadata,
} from "../../services/storage/storage.service.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import { postJobSystemMessage } from "../messaging/messaging.service.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import type {
  CreateDisputeInput,
  CreateModerationReportInput,
  RespondDisputeInput,
} from "./disputes.schemas.js";

const DISPUTE_SELECT = {
  id: true,
  jobId: true,
  raisedById: true,
  againstUserId: true,
  collegeId: true,
  reasonCategory: true,
  reason: true,
  evidenceNotes: true,
  evidenceUrls: true,
  respondentResponse: true,
  respondedAt: true,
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
} satisfies Prisma.DisputeSelect;

async function uploadDisputeFiles(
  disputeId: string,
  files: UploadedFileInput[],
): Promise<UploadedAttachmentMetadata[]> {
  if (files.length === 0) {
    return [];
  }
  if (files.length > env.attachmentMaxCount) {
    throw new AppError(
      400,
      "TOO_MANY_FILES",
      `You can attach at most ${env.attachmentMaxCount} evidence files`,
    );
  }
  for (const file of files) {
    validateAttachmentBuffer(file.buffer, file.mimetype);
  }
  const uploaded: UploadedAttachmentMetadata[] = [];
  try {
    for (const file of files) {
      const meta = await uploadDisputeEvidenceObject({
        disputeId,
        buffer: file.buffer,
        originalFilename: file.originalname,
        declaredMimeType: file.mimetype,
      });
      uploaded.push(meta);
    }
    return uploaded;
  } catch (error) {
    await Promise.all(uploaded.map((u) => deleteStoredObject(u.key).catch(() => undefined)));
    throw error;
  }
}

function formatDispute<
  T extends {
    evidenceAttachments: Array<{
      id: string;
      uploadedById: string;
      originalFilename: string;
      mimeType: string;
      sizeBytes: number;
      createdAt: Date;
    }>;
    id: string;
  },
>(dispute: T) {
  return {
    ...dispute,
    evidenceAttachments: dispute.evidenceAttachments.map((att) => ({
      ...att,
      downloadUrl: `/api/disputes/${dispute.id}/evidence/${att.id}`,
    })),
  };
}

export async function createJobDispute(params: {
  jobId: string;
  auth: AuthContext;
  input: CreateDisputeInput;
  files?: UploadedFileInput[];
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
      assignmentRequest: { select: { title: true, deletedAt: true } },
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

  const existingOpen = await prisma.dispute.findFirst({
    where: {
      jobId: job.id,
      status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
    },
    select: { id: true },
  });
  if (existingOpen) {
    throw new AppError(
      409,
      "DISPUTE_ALREADY_OPEN",
      "An active dispute is already open on this job",
    );
  }

  const againstUserId = job.requesterId === params.auth.user.id ? job.providerId : job.requesterId;
  const disputeId = `dsp_${crypto.randomBytes(12).toString("hex")}`;
  const uploadedFiles = await uploadDisputeFiles(disputeId, params.files ?? []);

  let createdDispute;
  try {
    createdDispute = await prisma.$transaction(async (tx) => {
      const dispute = await tx.dispute.create({
        data: {
          id: disputeId,
          jobId: job.id,
          raisedById: params.auth.user.id,
          againstUserId,
          collegeId: job.collegeId,
          reasonCategory: params.input.reasonCategory,
          reason: params.input.reason,
          evidenceNotes: params.input.evidenceNotes ?? null,
          evidenceUrls: params.input.evidenceUrls ?? [],
          status: DisputeStatus.OPEN,
          ...(uploadedFiles.length > 0
            ? {
                evidenceAttachments: {
                  create: uploadedFiles.map((file) => ({
                    uploadedById: params.auth.user.id,
                    originalFilename: file.originalFilename,
                    storageKey: file.key,
                    mimeType: file.mimeType,
                    sizeBytes: file.sizeBytes,
                  })),
                },
              }
            : {}),
        },
        select: DISPUTE_SELECT,
      });

      const now = new Date();
      await tx.jobAgreement.update({
        where: { id: job.id },
        data: {
          preDisputeJobStatus: job.jobStatus === JobStatus.DISPUTED ? undefined : job.jobStatus,
          jobStatus: JobStatus.DISPUTED,
          lastActivityAt: now,
        },
      });

      await tx.jobActivity.create({
        data: {
          jobId: job.id,
          actorId: params.auth.user.id,
          type: JobActivityType.DISPUTE_OPENED,
          message: `Dispute opened (${params.input.reasonCategory}): ${params.input.reason}`,
          metadata: {
            disputeId: dispute.id,
            reasonCategory: params.input.reasonCategory,
            previousJobStatus: job.jobStatus,
            evidenceCount: uploadedFiles.length,
          },
        },
      });

      return dispute;
    });
  } catch (error) {
    await Promise.all(uploadedFiles.map((f) => deleteStoredObject(f.key).catch(() => undefined)));
    throw error;
  }

  const formatted = formatDispute(createdDispute);

  await Promise.allSettled([
    postJobSystemMessage({
      jobId: job.id,
      collegeId: job.collegeId,
      requesterId: job.requesterId,
      providerId: job.providerId,
      body: `A dispute (${params.input.reasonCategory}) was opened on this job. Job completion and cancellation are paused until reviewed. Note: raising a dispute does not automatically assign fault.`,
      metadata: { event: JobActivityType.DISPUTE_OPENED, disputeId: formatted.id },
    }),
    createAndDispatchNotification({
      userId: againstUserId,
      type: NotificationType.DISPUTE_OPENED,
      title: "Dispute opened — response requested",
      body: `A dispute was opened on "${job.assignmentRequest.title}". You can submit your response and supporting evidence on the job page.`,
      actionUrl: `/jobs/${job.id}`,
      entityType: "JOB",
      entityId: job.id,
    }),
  ]);

  return { dispute: formatted };
}

export async function respondToDispute(params: {
  disputeId: string;
  auth: AuthContext;
  input: RespondDisputeInput;
  files?: UploadedFileInput[];
}) {
  const prisma = getPrismaClient();

  const existing = await prisma.dispute.findUnique({
    where: { id: params.disputeId },
    select: {
      id: true,
      jobId: true,
      raisedById: true,
      againstUserId: true,
      collegeId: true,
      status: true,
      job: {
        select: {
          id: true,
          collegeId: true,
          requesterId: true,
          providerId: true,
          assignmentRequest: { select: { title: true, deletedAt: true } },
        },
      },
    },
  });

  if (!existing || existing.job.assignmentRequest.deletedAt !== null) {
    throw new AppError(404, "DISPUTE_NOT_FOUND", "Dispute not found");
  }

  if (existing.againstUserId !== params.auth.user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the respondent participant can submit the counterparty response to this dispute",
    );
  }

  if (existing.status !== DisputeStatus.OPEN && existing.status !== DisputeStatus.UNDER_REVIEW) {
    throw new AppError(
      409,
      "DISPUTE_CLOSED",
      "Responses cannot be submitted after a dispute is resolved or dismissed",
    );
  }

  const uploadedFiles = await uploadDisputeFiles(existing.id, params.files ?? []);

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const row = await tx.dispute.update({
        where: { id: existing.id },
        data: {
          respondentResponse: params.input.response,
          respondedAt: now,
          ...(uploadedFiles.length > 0
            ? {
                evidenceAttachments: {
                  create: uploadedFiles.map((file) => ({
                    uploadedById: params.auth.user.id,
                    originalFilename: file.originalFilename,
                    storageKey: file.key,
                    mimeType: file.mimeType,
                    sizeBytes: file.sizeBytes,
                  })),
                },
              }
            : {}),
        },
        select: DISPUTE_SELECT,
      });

      await tx.jobAgreement.update({
        where: { id: existing.jobId },
        data: { lastActivityAt: now },
      });

      await tx.jobActivity.create({
        data: {
          jobId: existing.jobId,
          actorId: params.auth.user.id,
          type: JobActivityType.DISPUTE_RESPONSE_ADDED,
          message: `Respondent submitted an explanation for dispute ${existing.id}`,
          metadata: { disputeId: existing.id, evidenceCount: uploadedFiles.length },
        },
      });

      return row;
    });
  } catch (error) {
    await Promise.all(uploadedFiles.map((f) => deleteStoredObject(f.key).catch(() => undefined)));
    throw error;
  }

  const formatted = formatDispute(updated);

  await Promise.allSettled([
    postJobSystemMessage({
      jobId: existing.job.id,
      collegeId: existing.job.collegeId,
      requesterId: existing.job.requesterId,
      providerId: existing.job.providerId,
      body: "The other participant submitted a formal response and evidence to the open dispute.",
      metadata: { event: JobActivityType.DISPUTE_RESPONSE_ADDED, disputeId: existing.id },
    }),
    createAndDispatchNotification({
      userId: existing.raisedById,
      type: NotificationType.DISPUTE_RESPONSE_ADDED,
      title: "Dispute response submitted",
      body: `The other participant responded to the dispute on "${existing.job.assignmentRequest.title}".`,
      actionUrl: `/jobs/${existing.job.id}`,
      entityType: "JOB",
      entityId: existing.job.id,
    }),
  ]);

  return { dispute: formatted };
}

export async function getDisputeEvidenceForDownload(params: {
  disputeId: string;
  attachmentId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();

  const attachment = await prisma.disputeEvidenceAttachment.findFirst({
    where: {
      id: params.attachmentId,
      disputeId: params.disputeId,
    },
    select: {
      storageKey: true,
      originalFilename: true,
      mimeType: true,
      dispute: {
        select: {
          collegeId: true,
          job: {
            select: {
              requesterId: true,
              providerId: true,
              assignmentRequest: { select: { deletedAt: true } },
            },
          },
        },
      },
    },
  });

  if (!attachment || attachment.dispute.job.assignmentRequest.deletedAt !== null) {
    throw new AppError(404, "EVIDENCE_NOT_FOUND", "Dispute evidence attachment not found");
  }

  const isAdmin = params.auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  const isParticipant =
    attachment.dispute.job.requesterId === params.auth.user.id ||
    attachment.dispute.job.providerId === params.auth.user.id;

  if (
    !isAdmin &&
    (!isParticipant || !hasCollegeAccess(params.auth, attachment.dispute.collegeId))
  ) {
    throw new AppError(404, "EVIDENCE_NOT_FOUND", "Dispute evidence attachment not found");
  }

  const buffer = await readStoredObject(attachment.storageKey);
  return {
    buffer,
    originalFilename: attachment.originalFilename,
    mimeType: attachment.mimeType,
  };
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

  return { disputes: disputes.map(formatDispute) };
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
