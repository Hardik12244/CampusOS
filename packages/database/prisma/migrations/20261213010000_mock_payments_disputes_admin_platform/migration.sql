-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('MOCK', 'CASHFREE_SANDBOX');

-- CreateEnum
CREATE TYPE "JobPaymentState" AS ENUM ('NOT_REQUIRED', 'AWAITING_PAYMENT', 'PAYMENT_PENDING', 'PAID', 'WORK_IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED', 'SETTLEMENT_PENDING', 'SETTLEMENT_INITIATED', 'SETTLED', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED', 'PAYMENT_FAILED', 'SETTLEMENT_FAILED');

-- CreateEnum
CREATE TYPE "PaymentEventSource" AS ENUM ('USER', 'SYSTEM', 'CASHFREE_API', 'CASHFREE_WEBHOOK', 'MOCK_SIMULATION', 'ADMIN');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_REFUND', 'RESOLVED_RELEASE', 'REJECTED');

-- CreateEnum
CREATE TYPE "DisputeResolutionDecision" AS ENUM ('NO_ACTION', 'REFUND_CLIENT', 'RELEASE_TO_MAKER', 'PARTIAL_SPLIT', 'REJECT_DISPUTE');

-- CreateEnum
CREATE TYPE "ModerationReportTargetType" AS ENUM ('USER', 'ASSIGNMENT_REQUEST', 'JOB');

-- AlterEnum
ALTER TYPE "JobActivityType" ADD VALUE 'DISPUTE_OPENED';
ALTER TYPE "JobActivityType" ADD VALUE 'DISPUTE_RESOLVED';
ALTER TYPE "JobActivityType" ADD VALUE 'PAYMENT_UPDATED';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_OPENED';
ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_RESOLVED';
ALTER TYPE "NotificationType" ADD VALUE 'DEADLINE_REMINDER';

-- DropIndex
DROP INDEX "maker_payout_accounts_userId_key";

-- AlterTable
ALTER TABLE "assignment_requests" ADD COLUMN     "moderatedAt" TIMESTAMP(3),
ADD COLUMN     "moderationReason" TEXT;

-- AlterTable
ALTER TABLE "cashfree_webhook_events" ADD COLUMN     "duplicateCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isDuplicateAttempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN     "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASHFREE_SANDBOX',
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'CASHFREE';

-- AlterTable
ALTER TABLE "job_agreements" ADD COLUMN     "deadlineReminderSentAt" TIMESTAMP(3),
ADD COLUMN     "paymentState" "JobPaymentState" NOT NULL DEFAULT 'NOT_REQUIRED';

-- AlterTable
ALTER TABLE "job_payment_orders" ADD COLUMN     "acceptedBidSnapshotPaise" INTEGER,
ADD COLUMN     "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASHFREE_SANDBOX',
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'CASHFREE',
ADD COLUMN     "webhookReceivedAt" TIMESTAMP(3);

-- Backfill immutable accepted bid snapshot for existing orders
UPDATE "job_payment_orders"
SET "acceptedBidSnapshotPaise" = "grossAmountPaise"
WHERE "acceptedBidSnapshotPaise" IS NULL;

-- AlterTable
ALTER TABLE "maker_payout_accounts" ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASHFREE_SANDBOX',
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'CASHFREE',
ADD COLUMN     "verificationNotes" TEXT;

-- CreateTable
CREATE TABLE "payment_events" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "paymentOrderId" TEXT,
    "disputeId" TEXT,
    "paymentMode" "PaymentMode" NOT NULL,
    "provider" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "source" "PaymentEventSource" NOT NULL,
    "previousState" TEXT,
    "nextState" TEXT,
    "amountPaise" INTEGER,
    "actorId" TEXT,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "paymentOrderId" TEXT,
    "raisedById" TEXT NOT NULL,
    "againstUserId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "evidenceNotes" TEXT,
    "evidenceUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "decision" "DisputeResolutionDecision",
    "adminNotes" TEXT,
    "resolutionNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_reports" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" "ModerationReportTargetType" NOT NULL,
    "targetUserId" TEXT,
    "assignmentRequestId" TEXT,
    "jobId" TEXT,
    "collegeId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CollegeMembershipReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "moderation_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_events_jobId_createdAt_idx" ON "payment_events"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "payment_events_paymentOrderId_createdAt_idx" ON "payment_events"("paymentOrderId", "createdAt");

-- CreateIndex
CREATE INDEX "payment_events_paymentMode_createdAt_idx" ON "payment_events"("paymentMode", "createdAt");

-- CreateIndex
CREATE INDEX "payment_events_eventType_createdAt_idx" ON "payment_events"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "disputes_jobId_status_idx" ON "disputes"("jobId", "status");

-- CreateIndex
CREATE INDEX "disputes_status_createdAt_idx" ON "disputes"("status", "createdAt");

-- CreateIndex
CREATE INDEX "disputes_collegeId_status_idx" ON "disputes"("collegeId", "status");

-- CreateIndex
CREATE INDEX "disputes_raisedById_createdAt_idx" ON "disputes"("raisedById", "createdAt");

-- Create unique partial constraint so at most one active dispute exists per job
CREATE UNIQUE INDEX "disputes_one_active_per_job_key"
ON "disputes" ("jobId")
WHERE "status" IN ('OPEN', 'UNDER_REVIEW');

-- CreateIndex
CREATE INDEX "admin_audit_logs_adminUserId_createdAt_idx" ON "admin_audit_logs"("adminUserId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_targetType_targetId_idx" ON "admin_audit_logs"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_createdAt_idx" ON "admin_audit_logs"("action", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_reports_collegeId_status_createdAt_idx" ON "moderation_reports"("collegeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_reports_status_createdAt_idx" ON "moderation_reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_reports_targetType_status_idx" ON "moderation_reports"("targetType", "status");

-- CreateIndex
CREATE INDEX "cashfree_webhook_events_paymentMode_createdAt_idx" ON "cashfree_webhook_events"("paymentMode", "createdAt");

-- CreateIndex
CREATE INDEX "job_agreements_paymentState_idx" ON "job_agreements"("paymentState");

-- CreateIndex
CREATE INDEX "job_payment_orders_paymentMode_status_createdAt_idx" ON "job_payment_orders"("paymentMode", "status", "createdAt");

-- CreateIndex
CREATE INDEX "maker_payout_accounts_paymentMode_status_idx" ON "maker_payout_accounts"("paymentMode", "status");

-- CreateIndex
CREATE UNIQUE INDEX "maker_payout_accounts_userId_paymentMode_key" ON "maker_payout_accounts"("userId", "paymentMode");

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_paymentOrderId_fkey" FOREIGN KEY ("paymentOrderId") REFERENCES "job_payment_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_paymentOrderId_fkey" FOREIGN KEY ("paymentOrderId") REFERENCES "job_payment_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_raisedById_fkey" FOREIGN KEY ("raisedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_againstUserId_fkey" FOREIGN KEY ("againstUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_assignmentRequestId_fkey" FOREIGN KEY ("assignmentRequestId") REFERENCES "assignment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
