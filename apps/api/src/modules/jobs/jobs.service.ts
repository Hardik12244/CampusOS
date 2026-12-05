import {
  AssignmentRequestStatus,
  CancellationRequestStatus,
  CollegeRole,
  JobActivityType,
  JobStatus,
  PlatformRole,
  Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { validateDeliverableBuffer } from "../../services/storage/imageValidation.js";
import {
  deleteStoredObject,
  readStoredObject,
  uploadJobDeliverableObject,
  type UploadedAttachmentMetadata,
} from "../../services/storage/storage.service.js";
import type { UploadedFileInput } from "../assignments/assignments.service.js";
import type {
  CreateJobReviewInput,
  InitiateCancellationInput,
  ListJobActivitiesQuery,
  ListJobSubmissionsQuery,
  ListMyJobsQuery,
  RequestRevisionInput,
  SubmitDeliverableInput,
} from "./jobs.schemas.js";

const PUBLIC_PROFILE_SELECT = {
  fullName: true,
  username: true,
  profileImageUrl: true,
  bio: true,
  course: true,
  branch: true,
  graduationYear: true,
} satisfies Prisma.ProfileSelect;

const JOB_SUMMARY_SELECT = {
  id: true,
  assignmentRequestId: true,
  acceptedBidId: true,
  requesterId: true,
  providerId: true,
  collegeId: true,
  agreedPricePaise: true,
  agreedDeadline: true,
  status: true,
  jobStatus: true,
  startedAt: true,
  submittedAt: true,
  completedAt: true,
  cancelledAt: true,
  approvedById: true,
  lastActivityAt: true,
  createdAt: true,
  updatedAt: true,
  assignmentRequest: {
    select: {
      id: true,
      title: true,
      description: true,
      additionalInstructions: true,
      category: true,
      budgetPaise: true,
      deadline: true,
      status: true,
      deletedAt: true,
      college: {
        select: {
          id: true,
          name: true,
          slug: true,
          shortName: true,
          city: true,
          state: true,
        },
      },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          originalFilename: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      },
    },
  },
  acceptedBid: {
    select: {
      id: true,
      proposedPricePaise: true,
      message: true,
      createdAt: true,
      acceptedAt: true,
    },
  },
  requester: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  provider: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  cancellationRequests: {
    where: { status: CancellationRequestStatus.PENDING },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: {
      id: true,
      initiatedById: true,
      reason: true,
      status: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      submissions: true,
      reviews: true,
    },
  },
} satisfies Prisma.JobAgreementSelect;

const SUBMISSION_SELECT = {
  id: true,
  jobId: true,
  versionNumber: true,
  submittedById: true,
  message: true,
  revisionRequestedById: true,
  revisionMessage: true,
  revisionRequestedAt: true,
  createdAt: true,
  submittedBy: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  revisionRequestedBy: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  attachments: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      originalFilename: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
    },
  },
} satisfies Prisma.JobSubmissionSelect;

const CANCELLATION_SELECT = {
  id: true,
  jobId: true,
  initiatedById: true,
  reason: true,
  status: true,
  respondedById: true,
  respondedAt: true,
  createdAt: true,
  updatedAt: true,
  initiatedBy: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  respondedBy: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
} satisfies Prisma.JobCancellationRequestSelect;

const ACTIVITY_SELECT = {
  id: true,
  jobId: true,
  actorId: true,
  type: true,
  message: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
} satisfies Prisma.JobActivitySelect;

const REVIEW_SELECT = {
  id: true,
  jobId: true,
  reviewerId: true,
  revieweeId: true,
  rating: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
  reviewer: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
  reviewee: {
    select: {
      id: true,
      profile: { select: PUBLIC_PROFILE_SELECT },
    },
  },
} satisfies Prisma.JobReviewSelect;

type JobSummaryRow = Prisma.JobAgreementGetPayload<{ select: typeof JOB_SUMMARY_SELECT }>;
type SubmissionRow = Prisma.JobSubmissionGetPayload<{ select: typeof SUBMISSION_SELECT }>;
type CancellationRow = Prisma.JobCancellationRequestGetPayload<{
  select: typeof CANCELLATION_SELECT;
}>;
type ActivityRow = Prisma.JobActivityGetPayload<{ select: typeof ACTIVITY_SELECT }>;
type ReviewRow = Prisma.JobReviewGetPayload<{ select: typeof REVIEW_SELECT }>;

function formatPublicUser(
  profile: {
    fullName: string;
    username: string;
    profileImageUrl: string | null;
    bio: string | null;
    course: string | null;
    branch: string | null;
    graduationYear: number | null;
  } | null,
) {
  return profile
    ? {
        fullName: profile.fullName,
        username: profile.username,
        profileImageUrl: profile.profileImageUrl,
        bio: profile.bio,
        course: profile.course,
        branch: profile.branch,
        graduationYear: profile.graduationYear,
      }
    : {
        fullName: "CampusOS Student",
        username: "student",
        profileImageUrl: null,
        bio: null,
        course: null,
        branch: null,
        graduationYear: null,
      };
}

function serializeJobSummary(row: JobSummaryRow, currentUserId: string) {
  return {
    id: row.id,
    assignmentRequestId: row.assignmentRequestId,
    acceptedBidId: row.acceptedBidId,
    requesterId: row.requesterId,
    providerId: row.providerId,
    collegeId: row.collegeId,
    agreedPricePaise: row.agreedPricePaise,
    agreedDeadline: row.agreedDeadline,
    jobStatus: row.jobStatus,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    approvedById: row.approvedById,
    lastActivityAt: row.lastActivityAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    viewerRole: row.requesterId === currentUserId ? ("REQUESTER" as const) : ("PROVIDER" as const),
    submissionCount: row._count.submissions,
    reviewCount: row._count.reviews,
    pendingCancellation: row.cancellationRequests[0] ?? null,
    assignmentRequest: {
      id: row.assignmentRequest.id,
      title: row.assignmentRequest.title,
      description: row.assignmentRequest.description,
      additionalInstructions: row.assignmentRequest.additionalInstructions,
      category: row.assignmentRequest.category,
      budgetPaise: row.assignmentRequest.budgetPaise,
      deadline: row.assignmentRequest.deadline,
      status: row.assignmentRequest.status,
      college: row.assignmentRequest.college,
      attachments: row.assignmentRequest.attachments,
    },
    acceptedBid: row.acceptedBid,
    requester: formatPublicUser(row.requester.profile),
    provider: formatPublicUser(row.provider.profile),
  };
}

function serializeSubmission(row: SubmissionRow) {
  return {
    id: row.id,
    jobId: row.jobId,
    versionNumber: row.versionNumber,
    submittedById: row.submittedById,
    message: row.message,
    revisionRequestedById: row.revisionRequestedById,
    revisionMessage: row.revisionMessage,
    revisionRequestedAt: row.revisionRequestedAt,
    createdAt: row.createdAt,
    submittedBy: formatPublicUser(row.submittedBy.profile),
    revisionRequestedBy: row.revisionRequestedBy
      ? formatPublicUser(row.revisionRequestedBy.profile)
      : null,
    attachments: row.attachments,
  };
}

function serializeCancellation(row: CancellationRow) {
  return {
    id: row.id,
    jobId: row.jobId,
    initiatedById: row.initiatedById,
    reason: row.reason,
    status: row.status,
    respondedById: row.respondedById,
    respondedAt: row.respondedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    initiatedBy: formatPublicUser(row.initiatedBy.profile),
    respondedBy: row.respondedBy ? formatPublicUser(row.respondedBy.profile) : null,
  };
}

function serializeActivity(row: ActivityRow) {
  return {
    id: row.id,
    jobId: row.jobId,
    actorId: row.actorId,
    type: row.type,
    message: row.message,
    metadata: row.metadata,
    createdAt: row.createdAt,
    actor: formatPublicUser(row.actor.profile),
  };
}

function serializeReview(row: ReviewRow) {
  return {
    id: row.id,
    jobId: row.jobId,
    reviewerId: row.reviewerId,
    revieweeId: row.revieweeId,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    reviewer: formatPublicUser(row.reviewer.profile),
    reviewee: formatPublicUser(row.reviewee.profile),
  };
}

interface LockedJobRow {
  id: string;
  requesterId: string;
  providerId: string;
  collegeId: string;
  jobStatus: JobStatus;
  assignmentRequestId: string;
  requestStatus: AssignmentRequestStatus;
  requestDeletedAt: Date | null;
}

async function lockAuthorizedJob(
  tx: Prisma.TransactionClient,
  jobId: string,
  auth: AuthContext,
  options: { allowCollegeAdmin?: boolean } = {},
): Promise<LockedJobRow> {
  const rows = await tx.$queryRaw<LockedJobRow[]>`
    SELECT
      ja."id",
      ja."requesterId",
      ja."providerId",
      ja."collegeId",
      ja."jobStatus",
      ja."assignmentRequestId",
      ar."status" AS "requestStatus",
      ar."deletedAt" AS "requestDeletedAt"
    FROM "job_agreements" ja
    JOIN "assignment_requests" ar ON ar."id" = ja."assignmentRequestId"
    WHERE ja."id" = ${jobId}
    FOR UPDATE OF ja
  `;

  const row = rows[0];
  if (
    !row ||
    row.requestDeletedAt !== null ||
    row.requestStatus === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const isPlatformAdmin =
    Boolean(options.allowCollegeAdmin) && auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  const isCollegeAdmin =
    Boolean(options.allowCollegeAdmin) &&
    auth.memberships.some(
      (m) => m.collegeId === row.collegeId && m.role === CollegeRole.COLLEGE_ADMIN,
    );

  if (!isPlatformAdmin && !isCollegeAdmin) {
    if (!hasCollegeAccess(auth, row.collegeId)) {
      throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
    }
    if (row.requesterId !== auth.user.id && row.providerId !== auth.user.id) {
      throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
    }
  }

  return row;
}

async function assertParticipantJobAccess(jobId: string, auth: AuthContext) {
  const prisma = getPrismaClient();
  const row = await prisma.jobAgreement.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      requesterId: true,
      providerId: true,
      collegeId: true,
      jobStatus: true,
      assignmentRequest: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !row ||
    row.assignmentRequest.deletedAt !== null ||
    row.assignmentRequest.status === AssignmentRequestStatus.DELETED ||
    !hasCollegeAccess(auth, row.collegeId) ||
    (row.requesterId !== auth.user.id && row.providerId !== auth.user.id)
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  return row;
}

export async function listMyJobs(params: {
  auth: AuthContext;
  collegeId: string;
  query: ListMyJobsQuery;
}) {
  const prisma = getPrismaClient();
  const offset = (params.query.page - 1) * params.query.limit;

  const participantFilter: Prisma.JobAgreementWhereInput =
    params.query.role === "REQUESTER"
      ? { requesterId: params.auth.user.id }
      : params.query.role === "PROVIDER"
        ? { providerId: params.auth.user.id }
        : {
            OR: [{ requesterId: params.auth.user.id }, { providerId: params.auth.user.id }],
          };

  const where: Prisma.JobAgreementWhereInput = {
    collegeId: params.collegeId,
    ...(params.query.status !== "ALL" ? { jobStatus: params.query.status } : {}),
    assignmentRequest: {
      deletedAt: null,
      status: { not: AssignmentRequestStatus.DELETED },
    },
    ...participantFilter,
  };

  const [total, rows] = await Promise.all([
    prisma.jobAgreement.count({ where }),
    prisma.jobAgreement.findMany({
      where,
      orderBy: [{ lastActivityAt: "desc" }, { createdAt: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: JOB_SUMMARY_SELECT,
    }),
  ]);

  return {
    jobs: rows.map((row) => serializeJobSummary(row, params.auth.user.id)),
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getJobDetails(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  const jobRow = await prisma.jobAgreement.findUnique({
    where: { id: params.jobId },
    select: JOB_SUMMARY_SELECT,
  });

  if (
    !jobRow ||
    jobRow.assignmentRequest.deletedAt !== null ||
    jobRow.assignmentRequest.status === AssignmentRequestStatus.DELETED ||
    !hasCollegeAccess(params.auth, jobRow.collegeId) ||
    (jobRow.requesterId !== params.auth.user.id && jobRow.providerId !== params.auth.user.id)
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const [submissions, cancellations, activities, reviews] = await Promise.all([
    prisma.jobSubmission.findMany({
      where: { jobId: jobRow.id },
      orderBy: [{ versionNumber: "desc" }],
      select: SUBMISSION_SELECT,
    }),
    prisma.jobCancellationRequest.findMany({
      where: { jobId: jobRow.id },
      orderBy: [{ createdAt: "desc" }],
      select: CANCELLATION_SELECT,
    }),
    prisma.jobActivity.findMany({
      where: { jobId: jobRow.id },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
      select: ACTIVITY_SELECT,
    }),
    prisma.jobReview.findMany({
      where: { jobId: jobRow.id },
      orderBy: [{ createdAt: "desc" }],
      select: REVIEW_SELECT,
    }),
  ]);

  const serializedReviews = reviews.map(serializeReview);

  return {
    job: serializeJobSummary(jobRow, params.auth.user.id),
    submissions: submissions.map(serializeSubmission),
    cancellationRequests: cancellations.map(serializeCancellation),
    activities: activities.map(serializeActivity),
    reviews: serializedReviews,
    myReview: serializedReviews.find((r) => r.reviewerId === params.auth.user.id) ?? null,
  };
}

export async function startWork(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

    if (job.providerId !== params.auth.user.id) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only the selected provider can start working on this job",
      );
    }

    if (job.jobStatus !== JobStatus.AWARDED) {
      throw new AppError(
        409,
        "INVALID_JOB_TRANSITION",
        `Cannot start work while job status is ${job.jobStatus}`,
      );
    }

    const now = new Date();
    const updated = await tx.jobAgreement.updateMany({
      where: { id: job.id, jobStatus: JobStatus.AWARDED },
      data: {
        jobStatus: JobStatus.IN_PROGRESS,
        startedAt: now,
        lastActivityAt: now,
      },
    });

    if (updated.count !== 1) {
      throw new AppError(409, "INVALID_JOB_TRANSITION", "Job could not be started");
    }

    await tx.jobActivity.create({
      data: {
        jobId: job.id,
        actorId: params.auth.user.id,
        type: JobActivityType.WORK_STARTED,
        message: "Provider started working on the assignment",
      },
    });
  });

  const refreshed = await prisma.jobAgreement.findUniqueOrThrow({
    where: { id: params.jobId },
    select: JOB_SUMMARY_SELECT,
  });

  return serializeJobSummary(refreshed, params.auth.user.id);
}

export async function submitDeliverable(params: {
  jobId: string;
  auth: AuthContext;
  input: SubmitDeliverableInput;
  files: UploadedFileInput[];
}) {
  const prisma = getPrismaClient();

  if (params.files.length > 5) {
    throw new AppError(
      400,
      "TOO_MANY_FILES",
      "You can attach at most 5 deliverable files per submission",
    );
  }

  for (const file of params.files) {
    validateDeliverableBuffer(file.buffer, file.originalname, file.mimetype);
  }

  let uploadedFiles: UploadedAttachmentMetadata[] = [];

  try {
    const submissionId = await prisma.$transaction(
      async (tx) => {
        const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

        if (job.providerId !== params.auth.user.id) {
          throw new AppError(
            403,
            "FORBIDDEN",
            "Only the assigned provider can submit deliverables",
          );
        }

        if (
          job.jobStatus !== JobStatus.IN_PROGRESS &&
          job.jobStatus !== JobStatus.REVISION_REQUESTED
        ) {
          throw new AppError(
            409,
            "INVALID_JOB_TRANSITION",
            `Deliverables can only be submitted when work is in progress or revision is requested (current status: ${job.jobStatus})`,
          );
        }

        const latest = await tx.jobSubmission.findFirst({
          where: { jobId: job.id },
          orderBy: { versionNumber: "desc" },
          select: { versionNumber: true },
        });
        const nextVersion = (latest?.versionNumber ?? 0) + 1;
        const isRevisionResubmission = job.jobStatus === JobStatus.REVISION_REQUESTED;

        const uploadedForSubmission: UploadedAttachmentMetadata[] = [];
        for (const file of params.files) {
          const meta = await uploadJobDeliverableObject({
            jobId: job.id,
            versionNumber: nextVersion,
            buffer: file.buffer,
            originalFilename: file.originalname,
            declaredMimeType: file.mimetype,
          });
          uploadedForSubmission.push(meta);
        }
        uploadedFiles = uploadedForSubmission;

        const now = new Date();
        const submission = await tx.jobSubmission.create({
          data: {
            jobId: job.id,
            versionNumber: nextVersion,
            submittedById: params.auth.user.id,
            message: params.input.message,
            ...(uploadedForSubmission.length > 0
              ? {
                  attachments: {
                    create: uploadedForSubmission.map((item) => ({
                      originalFilename: item.originalFilename,
                      storageKey: item.key,
                      mimeType: item.mimeType,
                      sizeBytes: item.sizeBytes,
                    })),
                  },
                }
              : {}),
          },
          select: { id: true },
        });

        await tx.jobAgreement.update({
          where: { id: job.id },
          data: {
            jobStatus: JobStatus.SUBMITTED,
            submittedAt: now,
            lastActivityAt: now,
          },
        });

        await tx.jobActivity.create({
          data: {
            jobId: job.id,
            actorId: params.auth.user.id,
            type: isRevisionResubmission
              ? JobActivityType.REVISED_DELIVERABLE_SUBMITTED
              : JobActivityType.DELIVERABLE_SUBMITTED,
            message: `Deliverable version ${nextVersion} submitted`,
            metadata: {
              submissionId: submission.id,
              versionNumber: nextVersion,
              attachmentCount: uploadedForSubmission.length,
            },
          },
        });

        return submission.id;
      },
      { timeout: 15_000 },
    );

    const [submissionRow, jobRow] = await Promise.all([
      prisma.jobSubmission.findUniqueOrThrow({
        where: { id: submissionId },
        select: SUBMISSION_SELECT,
      }),
      prisma.jobAgreement.findUniqueOrThrow({
        where: { id: params.jobId },
        select: JOB_SUMMARY_SELECT,
      }),
    ]);

    return {
      submission: serializeSubmission(submissionRow),
      job: serializeJobSummary(jobRow, params.auth.user.id),
    };
  } catch (error) {
    await Promise.all(
      uploadedFiles.map((item) => deleteStoredObject(item.key).catch(() => undefined)),
    );
    throw error;
  }
}

export async function listJobSubmissions(params: {
  jobId: string;
  auth: AuthContext;
  query: ListJobSubmissionsQuery;
}) {
  const prisma = getPrismaClient();
  await assertParticipantJobAccess(params.jobId, params.auth);

  const offset = (params.query.page - 1) * params.query.limit;
  const where: Prisma.JobSubmissionWhereInput = { jobId: params.jobId };

  const [total, rows] = await Promise.all([
    prisma.jobSubmission.count({ where }),
    prisma.jobSubmission.findMany({
      where,
      orderBy: [{ versionNumber: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: SUBMISSION_SELECT,
    }),
  ]);

  return {
    submissions: rows.map(serializeSubmission),
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getDeliverableAttachmentForDownload(params: {
  jobId: string;
  submissionId: string;
  attachmentId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();
  await assertParticipantJobAccess(params.jobId, params.auth);

  const attachment = await prisma.jobSubmissionAttachment.findFirst({
    where: {
      id: params.attachmentId,
      submissionId: params.submissionId,
      submission: {
        jobId: params.jobId,
      },
    },
    select: {
      storageKey: true,
      originalFilename: true,
      mimeType: true,
    },
  });

  if (!attachment) {
    throw new AppError(404, "ATTACHMENT_NOT_FOUND", "Deliverable attachment not found");
  }

  const buffer = await readStoredObject(attachment.storageKey);

  return {
    buffer,
    originalFilename: attachment.originalFilename,
    mimeType: attachment.mimeType,
  };
}

export async function requestRevision(params: {
  jobId: string;
  auth: AuthContext;
  input: RequestRevisionInput;
}) {
  const prisma = getPrismaClient();

  const updatedSubmissionId = await prisma.$transaction(async (tx) => {
    const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

    if (job.requesterId !== params.auth.user.id) {
      throw new AppError(403, "FORBIDDEN", "Only the requester can request revisions");
    }

    if (job.jobStatus !== JobStatus.SUBMITTED) {
      throw new AppError(
        409,
        "INVALID_JOB_TRANSITION",
        `Revisions can only be requested on a submitted delivery (current status: ${job.jobStatus})`,
      );
    }

    const latestSubmission = await tx.jobSubmission.findFirst({
      where: { jobId: job.id },
      orderBy: { versionNumber: "desc" },
      select: { id: true, versionNumber: true },
    });

    if (!latestSubmission) {
      throw new AppError(409, "NO_SUBMISSION_FOUND", "No deliverable submission found to revise");
    }

    const now = new Date();
    await tx.jobSubmission.update({
      where: { id: latestSubmission.id },
      data: {
        revisionRequestedById: params.auth.user.id,
        revisionMessage: params.input.message,
        revisionRequestedAt: now,
      },
    });

    await tx.jobAgreement.update({
      where: { id: job.id },
      data: {
        jobStatus: JobStatus.REVISION_REQUESTED,
        lastActivityAt: now,
      },
    });

    await tx.jobActivity.create({
      data: {
        jobId: job.id,
        actorId: params.auth.user.id,
        type: JobActivityType.REVISION_REQUESTED,
        message: params.input.message,
        metadata: {
          submissionId: latestSubmission.id,
          versionNumber: latestSubmission.versionNumber,
        },
      },
    });

    return latestSubmission.id;
  });

  const [submissionRow, jobRow] = await Promise.all([
    prisma.jobSubmission.findUniqueOrThrow({
      where: { id: updatedSubmissionId },
      select: SUBMISSION_SELECT,
    }),
    prisma.jobAgreement.findUniqueOrThrow({
      where: { id: params.jobId },
      select: JOB_SUMMARY_SELECT,
    }),
  ]);

  return {
    submission: serializeSubmission(submissionRow),
    job: serializeJobSummary(jobRow, params.auth.user.id),
  };
}

export async function approveFinalDelivery(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

    if (job.requesterId !== params.auth.user.id) {
      throw new AppError(403, "FORBIDDEN", "Only the requester can approve the final delivery");
    }

    if (job.jobStatus !== JobStatus.SUBMITTED) {
      throw new AppError(
        409,
        "INVALID_JOB_TRANSITION",
        `Final delivery can only be approved after submission (current status: ${job.jobStatus})`,
      );
    }

    const latestSubmission = await tx.jobSubmission.findFirst({
      where: { jobId: job.id },
      orderBy: { versionNumber: "desc" },
      select: { id: true, versionNumber: true },
    });

    if (!latestSubmission) {
      throw new AppError(409, "NO_SUBMISSION_FOUND", "No deliverable submission found to approve");
    }

    const now = new Date();
    const updated = await tx.jobAgreement.updateMany({
      where: { id: job.id, jobStatus: JobStatus.SUBMITTED },
      data: {
        jobStatus: JobStatus.COMPLETED,
        completedAt: now,
        approvedById: params.auth.user.id,
        lastActivityAt: now,
      },
    });

    if (updated.count !== 1) {
      throw new AppError(409, "INVALID_JOB_TRANSITION", "Job could not be approved");
    }

    await tx.jobActivity.create({
      data: {
        jobId: job.id,
        actorId: params.auth.user.id,
        type: JobActivityType.DELIVERY_APPROVED,
        message: `Final delivery (v${latestSubmission.versionNumber}) approved and job completed`,
        metadata: {
          submissionId: latestSubmission.id,
          versionNumber: latestSubmission.versionNumber,
        },
      },
    });
  });

  const jobRow = await prisma.jobAgreement.findUniqueOrThrow({
    where: { id: params.jobId },
    select: JOB_SUMMARY_SELECT,
  });

  return serializeJobSummary(jobRow, params.auth.user.id);
}

export async function initiateCancellation(params: {
  jobId: string;
  auth: AuthContext;
  input: InitiateCancellationInput;
}) {
  const prisma = getPrismaClient();

  try {
    const cancellationId = await prisma.$transaction(async (tx) => {
      const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

      if (job.jobStatus === JobStatus.COMPLETED) {
        throw new AppError(409, "JOB_COMPLETED", "Completed jobs cannot be cancelled");
      }

      if (job.jobStatus === JobStatus.CANCELLED) {
        throw new AppError(409, "JOB_ALREADY_CANCELLED", "This job is already cancelled");
      }

      const existingPending = await tx.jobCancellationRequest.findFirst({
        where: { jobId: job.id, status: CancellationRequestStatus.PENDING },
        select: { id: true },
      });

      if (existingPending) {
        throw new AppError(
          409,
          "CANCELLATION_ALREADY_PENDING",
          "A cancellation request is already pending on this job",
        );
      }

      const now = new Date();
      const created = await tx.jobCancellationRequest.create({
        data: {
          jobId: job.id,
          initiatedById: params.auth.user.id,
          reason: params.input.reason,
          status: CancellationRequestStatus.PENDING,
        },
        select: { id: true },
      });

      await tx.jobAgreement.update({
        where: { id: job.id },
        data: { lastActivityAt: now },
      });

      await tx.jobActivity.create({
        data: {
          jobId: job.id,
          actorId: params.auth.user.id,
          type: JobActivityType.CANCELLATION_INITIATED,
          message: params.input.reason,
          metadata: {
            cancellationId: created.id,
            jobStatusAtInitiation: job.jobStatus,
          },
        },
      });

      return created.id;
    });

    const cancellationRow = await prisma.jobCancellationRequest.findUniqueOrThrow({
      where: { id: cancellationId },
      select: CANCELLATION_SELECT,
    });

    return serializeCancellation(cancellationRow);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      (error.message.includes("job_cancellation_requests_one_pending_per_job_key") ||
        JSON.stringify(error.meta ?? {}).includes("jobId"))
    ) {
      throw new AppError(
        409,
        "CANCELLATION_ALREADY_PENDING",
        "A cancellation request is already pending on this job",
      );
    }
    throw error;
  }
}

export async function acceptCancellation(params: {
  jobId: string;
  cancellationId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const job = await lockAuthorizedJob(tx, params.jobId, params.auth, { allowCollegeAdmin: true });

    if (job.jobStatus === JobStatus.COMPLETED) {
      throw new AppError(409, "JOB_COMPLETED", "Completed jobs cannot be cancelled");
    }

    if (job.jobStatus === JobStatus.CANCELLED) {
      throw new AppError(409, "JOB_ALREADY_CANCELLED", "This job is already cancelled");
    }

    const cancellation = await tx.jobCancellationRequest.findFirst({
      where: { id: params.cancellationId, jobId: job.id },
      select: { id: true, initiatedById: true, status: true },
    });

    if (!cancellation) {
      throw new AppError(404, "CANCELLATION_NOT_FOUND", "Cancellation request not found");
    }

    if (cancellation.status !== CancellationRequestStatus.PENDING) {
      throw new AppError(
        409,
        "CANCELLATION_NOT_PENDING",
        "This cancellation request has already been resolved",
      );
    }

    const isAdmin =
      params.auth.user.platformRole === PlatformRole.PLATFORM_ADMIN ||
      params.auth.memberships.some(
        (m) => m.collegeId === job.collegeId && m.role === CollegeRole.COLLEGE_ADMIN,
      );

    if (!isAdmin && cancellation.initiatedById === params.auth.user.id) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "The other participant must accept this cancellation request",
      );
    }

    const now = new Date();
    const updatedCancellation = await tx.jobCancellationRequest.updateMany({
      where: { id: cancellation.id, status: CancellationRequestStatus.PENDING },
      data: {
        status: CancellationRequestStatus.ACCEPTED,
        respondedById: params.auth.user.id,
        respondedAt: now,
      },
    });

    if (updatedCancellation.count !== 1) {
      throw new AppError(
        409,
        "CANCELLATION_NOT_PENDING",
        "This cancellation request has already been resolved",
      );
    }

    await tx.jobAgreement.update({
      where: { id: job.id },
      data: {
        jobStatus: JobStatus.CANCELLED,
        cancelledAt: now,
        lastActivityAt: now,
      },
    });

    await tx.jobActivity.create({
      data: {
        jobId: job.id,
        actorId: params.auth.user.id,
        type: JobActivityType.CANCELLATION_ACCEPTED,
        message: "Cancellation request accepted; job cancelled",
        metadata: {
          cancellationId: cancellation.id,
          previousJobStatus: job.jobStatus,
        },
      },
    });
  });

  const [cancellationRow, jobRow] = await Promise.all([
    prisma.jobCancellationRequest.findUniqueOrThrow({
      where: { id: params.cancellationId },
      select: CANCELLATION_SELECT,
    }),
    prisma.jobAgreement.findUniqueOrThrow({
      where: { id: params.jobId },
      select: JOB_SUMMARY_SELECT,
    }),
  ]);

  return {
    cancellation: serializeCancellation(cancellationRow),
    job: serializeJobSummary(jobRow, params.auth.user.id),
  };
}

export async function rejectCancellation(params: {
  jobId: string;
  cancellationId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();

  await prisma.$transaction(async (tx) => {
    const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

    if (job.jobStatus === JobStatus.COMPLETED || job.jobStatus === JobStatus.CANCELLED) {
      throw new AppError(
        409,
        "INVALID_JOB_TRANSITION",
        "Cannot respond to cancellation on a finished job",
      );
    }

    const cancellation = await tx.jobCancellationRequest.findFirst({
      where: { id: params.cancellationId, jobId: job.id },
      select: { id: true, initiatedById: true, status: true },
    });

    if (!cancellation) {
      throw new AppError(404, "CANCELLATION_NOT_FOUND", "Cancellation request not found");
    }

    if (cancellation.status !== CancellationRequestStatus.PENDING) {
      throw new AppError(
        409,
        "CANCELLATION_NOT_PENDING",
        "This cancellation request has already been resolved",
      );
    }

    if (cancellation.initiatedById === params.auth.user.id) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You cannot reject a cancellation request you initiated",
      );
    }

    const now = new Date();
    const updatedCancellation = await tx.jobCancellationRequest.updateMany({
      where: { id: cancellation.id, status: CancellationRequestStatus.PENDING },
      data: {
        status: CancellationRequestStatus.REJECTED,
        respondedById: params.auth.user.id,
        respondedAt: now,
      },
    });

    if (updatedCancellation.count !== 1) {
      throw new AppError(
        409,
        "CANCELLATION_NOT_PENDING",
        "This cancellation request has already been resolved",
      );
    }

    await tx.jobAgreement.update({
      where: { id: job.id },
      data: { lastActivityAt: now },
    });

    await tx.jobActivity.create({
      data: {
        jobId: job.id,
        actorId: params.auth.user.id,
        type: JobActivityType.CANCELLATION_REJECTED,
        message: "Cancellation request declined; job continues",
        metadata: {
          cancellationId: cancellation.id,
          retainedJobStatus: job.jobStatus,
        },
      },
    });
  });

  const [cancellationRow, jobRow] = await Promise.all([
    prisma.jobCancellationRequest.findUniqueOrThrow({
      where: { id: params.cancellationId },
      select: CANCELLATION_SELECT,
    }),
    prisma.jobAgreement.findUniqueOrThrow({
      where: { id: params.jobId },
      select: JOB_SUMMARY_SELECT,
    }),
  ]);

  return {
    cancellation: serializeCancellation(cancellationRow),
    job: serializeJobSummary(jobRow, params.auth.user.id),
  };
}

export async function listJobActivities(params: {
  jobId: string;
  auth: AuthContext;
  query: ListJobActivitiesQuery;
}) {
  const prisma = getPrismaClient();
  await assertParticipantJobAccess(params.jobId, params.auth);

  const offset = (params.query.page - 1) * params.query.limit;
  const where: Prisma.JobActivityWhereInput = { jobId: params.jobId };

  const [total, rows] = await Promise.all([
    prisma.jobActivity.count({ where }),
    prisma.jobActivity.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: offset,
      take: params.query.limit,
      select: ACTIVITY_SELECT,
    }),
  ]);

  return {
    activities: rows.map(serializeActivity),
    pagination: {
      total,
      page: params.query.page,
      limit: params.query.limit,
      totalPages: Math.max(1, Math.ceil(total / params.query.limit)),
      hasMore: offset + rows.length < total,
    },
  };
}

export async function submitJobReview(params: {
  jobId: string;
  auth: AuthContext;
  input: CreateJobReviewInput;
}) {
  const prisma = getPrismaClient();

  try {
    const reviewId = await prisma.$transaction(async (tx) => {
      const job = await lockAuthorizedJob(tx, params.jobId, params.auth);

      if (job.jobStatus !== JobStatus.COMPLETED) {
        throw new AppError(
          409,
          "JOB_NOT_COMPLETED",
          "Reviews can only be submitted after final work is approved and completed",
        );
      }

      const revieweeId = job.requesterId === params.auth.user.id ? job.providerId : job.requesterId;

      if (revieweeId === params.auth.user.id) {
        throw new AppError(400, "SELF_REVIEW_FORBIDDEN", "You cannot review yourself");
      }

      const existing = await tx.jobReview.findUnique({
        where: {
          jobId_reviewerId: {
            jobId: job.id,
            reviewerId: params.auth.user.id,
          },
        },
        select: { id: true },
      });

      if (existing) {
        throw new AppError(
          409,
          "DUPLICATE_REVIEW",
          "You have already submitted a review for this job",
        );
      }

      const now = new Date();
      const review = await tx.jobReview.create({
        data: {
          jobId: job.id,
          reviewerId: params.auth.user.id,
          revieweeId,
          rating: params.input.rating,
          comment: params.input.comment,
        },
        select: { id: true },
      });

      await tx.jobAgreement.update({
        where: { id: job.id },
        data: { lastActivityAt: now },
      });

      await tx.jobActivity.create({
        data: {
          jobId: job.id,
          actorId: params.auth.user.id,
          type: JobActivityType.REVIEW_SUBMITTED,
          message: `Submitted a ${params.input.rating}-star review`,
          metadata: {
            reviewId: review.id,
            rating: params.input.rating,
            revieweeId,
          },
        },
      });

      return review.id;
    });

    const row = await prisma.jobReview.findUniqueOrThrow({
      where: { id: reviewId },
      select: REVIEW_SELECT,
    });

    return serializeReview(row);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_REVIEW",
        "You have already submitted a review for this job",
      );
    }
    throw error;
  }
}

export async function listJobReviews(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  await assertParticipantJobAccess(params.jobId, params.auth);

  const rows = await prisma.jobReview.findMany({
    where: { jobId: params.jobId },
    orderBy: [{ createdAt: "desc" }],
    select: REVIEW_SELECT,
  });

  const reviews = rows.map(serializeReview);

  return {
    reviews,
    myReview: reviews.find((r) => r.reviewerId === params.auth.user.id) ?? null,
  };
}
