-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('AWARDED', 'IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CancellationRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "JobActivityType" AS ENUM ('JOB_AWARDED', 'WORK_STARTED', 'DELIVERABLE_SUBMITTED', 'REVISION_REQUESTED', 'REVISED_DELIVERABLE_SUBMITTED', 'DELIVERY_APPROVED', 'CANCELLATION_INITIATED', 'CANCELLATION_ACCEPTED', 'CANCELLATION_REJECTED', 'REVIEW_SUBMITTED');

-- AlterTable
ALTER TABLE "job_agreements" ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "jobStatus" "JobStatus" NOT NULL DEFAULT 'AWARDED',
ADD COLUMN     "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "job_submissions" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "submittedById" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "revisionRequestedById" TEXT,
    "revisionMessage" TEXT,
    "revisionRequestedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_submission_attachments" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_submission_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_cancellation_requests" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "respondedById" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_activities" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" "JobActivityType" NOT NULL,
    "message" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_reviews" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "revieweeId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_submissions_jobId_createdAt_idx" ON "job_submissions"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "job_submissions_submittedById_idx" ON "job_submissions"("submittedById");

-- CreateIndex
CREATE UNIQUE INDEX "job_submissions_jobId_versionNumber_key" ON "job_submissions"("jobId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "job_submission_attachments_storageKey_key" ON "job_submission_attachments"("storageKey");

-- CreateIndex
CREATE INDEX "job_submission_attachments_submissionId_idx" ON "job_submission_attachments"("submissionId");

-- CreateIndex
CREATE INDEX "job_cancellation_requests_jobId_status_createdAt_idx" ON "job_cancellation_requests"("jobId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "job_activities_jobId_createdAt_idx" ON "job_activities"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "job_reviews_revieweeId_createdAt_idx" ON "job_reviews"("revieweeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "job_reviews_jobId_reviewerId_key" ON "job_reviews"("jobId", "reviewerId");

-- CreateIndex
CREATE INDEX "job_agreements_requesterId_jobStatus_lastActivityAt_idx" ON "job_agreements"("requesterId", "jobStatus", "lastActivityAt");

-- CreateIndex
CREATE INDEX "job_agreements_providerId_jobStatus_lastActivityAt_idx" ON "job_agreements"("providerId", "jobStatus", "lastActivityAt");

-- CreateIndex
CREATE INDEX "job_agreements_collegeId_jobStatus_idx" ON "job_agreements"("collegeId", "jobStatus");

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_submissions" ADD CONSTRAINT "job_submissions_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_submissions" ADD CONSTRAINT "job_submissions_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_submissions" ADD CONSTRAINT "job_submissions_revisionRequestedById_fkey" FOREIGN KEY ("revisionRequestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_submission_attachments" ADD CONSTRAINT "job_submission_attachments_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "job_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_cancellation_requests" ADD CONSTRAINT "job_cancellation_requests_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_cancellation_requests" ADD CONSTRAINT "job_cancellation_requests_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_cancellation_requests" ADD CONSTRAINT "job_cancellation_requests_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_activities" ADD CONSTRAINT "job_activities_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_activities" ADD CONSTRAINT "job_activities_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_reviews" ADD CONSTRAINT "job_reviews_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_reviews" ADD CONSTRAINT "job_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_reviews" ADD CONSTRAINT "job_reviews_revieweeId_fkey" FOREIGN KEY ("revieweeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Phase 5 PostgreSQL Integrity & Concurrency Invariants:
-- 1. Enforce at most one active PENDING cancellation request per job.
CREATE UNIQUE INDEX "job_cancellation_requests_one_pending_per_job_key"
ON "job_cancellation_requests"("jobId")
WHERE "status" = 'PENDING';

-- 2. Enforce strictly positive submission version numbers.
ALTER TABLE "job_submissions"
ADD CONSTRAINT "job_submissions_versionNumber_positive_chk" CHECK ("versionNumber" > 0);

-- 3. Enforce valid 1..5 ratings and forbid self-reviews at the database level.
ALTER TABLE "job_reviews"
ADD CONSTRAINT "job_reviews_rating_range_chk" CHECK ("rating" >= 1 AND "rating" <= 5);

ALTER TABLE "job_reviews"
ADD CONSTRAINT "job_reviews_no_self_review_chk" CHECK ("reviewerId" <> "revieweeId");

-- 4. Non-destructive backfill for pre-existing Phase 4 agreements.
UPDATE "job_agreements"
SET "lastActivityAt" = COALESCE("updatedAt", "createdAt")
WHERE "lastActivityAt" IS NOT NULL;

INSERT INTO "job_activities" ("id", "jobId", "actorId", "type", "message", "metadata", "createdAt")
SELECT
  'act_init_' || ja."id",
  ja."id",
  ja."requesterId",
  'JOB_AWARDED'::"JobActivityType",
  'Provider selected and job agreement created',
  jsonb_build_object('agreedPricePaise', ja."agreedPricePaise"),
  ja."createdAt"
FROM "job_agreements" ja
WHERE NOT EXISTS (
  SELECT 1 FROM "job_activities" act WHERE act."jobId" = ja."id" AND act."type" = 'JOB_AWARDED'
);
