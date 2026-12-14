-- 1. Create new enums for Trust, Direct Handover, Disputes & Monetisation
CREATE TYPE "DirectPaymentMethod" AS ENUM ('UPI', 'CASH');
CREATE TYPE "UpiVisibility" AS ENUM ('PUBLIC', 'JOB_PARTICIPANTS_ONLY');
CREATE TYPE "AmendmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "HandoverParticipantRole" AS ENUM ('REQUESTER', 'PROVIDER');
CREATE TYPE "DisputeReasonCategory" AS ENUM (
  'WORK_INCOMPLETE',
  'REQUIREMENTS_MISMATCH',
  'MAKER_NO_SHOW',
  'CLIENT_NO_SHOW',
  'NON_PAYMENT_AFTER_HANDOVER',
  'NON_HANDOVER',
  'PAYMENT_DISAGREEMENT',
  'OTHER'
);
CREATE TYPE "PlanRoleScope" AS ENUM ('CLIENT', 'MAKER');
CREATE TYPE "PlanBillingKind" AS ENUM ('FREE', 'PER_REQUEST', 'WEEKLY_SUBSCRIPTION');
CREATE TYPE "PlanSubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED');
CREATE TYPE "PlanPaymentStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'PAID');

-- 2. Extend JobStatus enum cleanly
ALTER TYPE "JobStatus" ADD VALUE IF NOT EXISTS 'HANDOVER_SCHEDULED';
ALTER TYPE "JobStatus" ADD VALUE IF NOT EXISTS 'AWAITING_MUTUAL_CONFIRMATION';
ALTER TYPE "JobStatus" ADD VALUE IF NOT EXISTS 'DISPUTED';

-- 3. Drop Cashfree-only notification / activity rows & recreate JobActivityType + NotificationType cleanly
DELETE FROM "job_activities" WHERE "type"::text = 'PAYMENT_UPDATED';
DELETE FROM "notifications" WHERE "type"::text IN ('PAYMENT_CONFIRMED', 'SETTLEMENT_UPDATED', 'REFUND_UPDATED');

CREATE TYPE "JobActivityType_new" AS ENUM (
  'JOB_AWARDED',
  'WORK_STARTED',
  'DELIVERABLE_SUBMITTED',
  'REVISION_REQUESTED',
  'REVISED_DELIVERABLE_SUBMITTED',
  'DELIVERY_APPROVED',
  'AMENDMENT_PROPOSED',
  'AMENDMENT_APPROVED',
  'AMENDMENT_REJECTED',
  'READY_FOR_HANDOVER',
  'HANDOVER_SCHEDULED',
  'HANDOVER_CONFIRMATION_SUBMITTED',
  'CANCELLATION_INITIATED',
  'CANCELLATION_ACCEPTED',
  'CANCELLATION_REJECTED',
  'REVIEW_SUBMITTED',
  'DISPUTE_OPENED',
  'DISPUTE_RESPONSE_ADDED',
  'DISPUTE_RESOLVED'
);
ALTER TABLE "job_activities"
  ALTER COLUMN "type" TYPE "JobActivityType_new" USING ("type"::text::"JobActivityType_new");
DROP TYPE "JobActivityType";
ALTER TYPE "JobActivityType_new" RENAME TO "JobActivityType";

CREATE TYPE "NotificationType_new" AS ENUM (
  'NEW_MESSAGE',
  'BID_RECEIVED',
  'BID_ACCEPTED',
  'BID_REJECTED',
  'BUDGET_UPDATED',
  'JOB_STARTED',
  'DELIVERABLE_SUBMITTED',
  'REVISION_REQUESTED',
  'READY_FOR_HANDOVER',
  'HANDOVER_SCHEDULED',
  'HANDOVER_CONFIRMATION_SUBMITTED',
  'AMENDMENT_PROPOSED',
  'AMENDMENT_RESPONDED',
  'JOB_COMPLETED',
  'JOB_CANCELLED',
  'CANCELLATION_REQUESTED',
  'CANCELLATION_REJECTED',
  'REVIEW_RECEIVED',
  'SYSTEM_ANNOUNCEMENT',
  'DISPUTE_OPENED',
  'DISPUTE_RESPONSE_ADDED',
  'DISPUTE_RESOLVED',
  'WARNING_ISSUED',
  'DEADLINE_REMINDER'
);
ALTER TABLE "notifications"
  ALTER COLUMN "type" TYPE "NotificationType_new" USING ("type"::text::"NotificationType_new");
DROP TYPE "NotificationType";
ALTER TYPE "NotificationType_new" RENAME TO "NotificationType";

-- 4. Remap DisputeStatus and DisputeResolutionDecision safely without losing existing disputes
DROP INDEX IF EXISTS "disputes_one_active_per_job_key";

CREATE TYPE "DisputeStatus_new" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "DisputeResolutionDecision_new" AS ENUM (
  'NO_FAULT',
  'MAKER_AT_FAULT',
  'CLIENT_AT_FAULT',
  'MUTUAL_SETTLEMENT',
  'JOB_CANCELLED',
  'DISMISSED'
);

ALTER TABLE "disputes" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "disputes"
  ALTER COLUMN "status" TYPE "DisputeStatus_new"
  USING (
    CASE "status"::text
      WHEN 'RESOLVED_REFUND' THEN 'RESOLVED'
      WHEN 'RESOLVED_RELEASE' THEN 'RESOLVED'
      WHEN 'REJECTED' THEN 'DISMISSED'
      WHEN 'UNDER_REVIEW' THEN 'UNDER_REVIEW'
      ELSE 'OPEN'
    END::"DisputeStatus_new"
  );
ALTER TABLE "disputes" ALTER COLUMN "status" SET DEFAULT 'OPEN'::"DisputeStatus_new";

ALTER TABLE "disputes"
  ALTER COLUMN "decision" TYPE "DisputeResolutionDecision_new"
  USING (
    CASE "decision"::text
      WHEN 'NO_ACTION' THEN 'NO_FAULT'
      WHEN 'REFUND_CLIENT' THEN 'MAKER_AT_FAULT'
      WHEN 'RELEASE_TO_MAKER' THEN 'CLIENT_AT_FAULT'
      WHEN 'PARTIAL_SPLIT' THEN 'MUTUAL_SETTLEMENT'
      WHEN 'REJECT_DISPUTE' THEN 'DISMISSED'
      ELSE NULL
    END::"DisputeResolutionDecision_new"
  );

DROP TYPE "DisputeStatus";
ALTER TYPE "DisputeStatus_new" RENAME TO "DisputeStatus";
DROP TYPE "DisputeResolutionDecision";
ALTER TYPE "DisputeResolutionDecision_new" RENAME TO "DisputeResolutionDecision";

CREATE UNIQUE INDEX "disputes_one_active_per_job_key"
  ON "disputes" ("jobId")
  WHERE "status" IN ('OPEN', 'UNDER_REVIEW');

-- 5. Remove Cashfree tables, columns & enums safely
ALTER TABLE "disputes" DROP CONSTRAINT IF EXISTS "disputes_paymentOrderId_fkey";
ALTER TABLE "disputes" DROP COLUMN IF EXISTS "paymentOrderId";

DROP INDEX IF EXISTS "job_agreements_paymentState_idx";
ALTER TABLE "job_agreements" DROP COLUMN IF EXISTS "paymentState";

DROP TABLE IF EXISTS "payment_events";
DROP TABLE IF EXISTS "cashfree_webhook_events";
DROP TABLE IF EXISTS "job_refunds";
DROP TABLE IF EXISTS "job_split_settlements";
DROP TABLE IF EXISTS "job_payment_orders";
DROP TABLE IF EXISTS "maker_payout_accounts";

DROP TYPE IF EXISTS "PaymentMode";
DROP TYPE IF EXISTS "JobPaymentState";
DROP TYPE IF EXISTS "PaymentEventSource";
DROP TYPE IF EXISTS "PaymentStatus";
DROP TYPE IF EXISTS "VendorAccountType";
DROP TYPE IF EXISTS "VendorStatus";
DROP TYPE IF EXISTS "SplitOrderStatus";
DROP TYPE IF EXISTS "RefundStatus";

-- 6. Extend existing tables for Trust, Handover, UPI & Account Restrictions
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "restrictedUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "restrictionReason" TEXT;

ALTER TABLE "profiles"
  ADD COLUMN IF NOT EXISTS "upiId" TEXT,
  ADD COLUMN IF NOT EXISTS "upiQrUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "upiQrKey" TEXT,
  ADD COLUMN IF NOT EXISTS "upiVisibility" "UpiVisibility" NOT NULL DEFAULT 'JOB_PARTICIPANTS_ONLY';

ALTER TABLE "job_agreements"
  ADD COLUMN IF NOT EXISTS "requirementsSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "additionalConditions" TEXT,
  ADD COLUMN IF NOT EXISTS "preDisputeJobStatus" "JobStatus",
  ADD COLUMN IF NOT EXISTS "handoverMethod" "DirectPaymentMethod",
  ADD COLUMN IF NOT EXISTS "handoverLocation" TEXT,
  ADD COLUMN IF NOT EXISTS "handoverScheduledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "handoverNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "readyForHandoverAt" TIMESTAMP(3);

ALTER TABLE "disputes"
  ADD COLUMN IF NOT EXISTS "reasonCategory" "DisputeReasonCategory" NOT NULL DEFAULT 'OTHER',
  ADD COLUMN IF NOT EXISTS "respondentResponse" TEXT,
  ADD COLUMN IF NOT EXISTS "respondedAt" TIMESTAMP(3);

-- 7. Create new Trust & Accountability tables
CREATE TABLE "job_agreement_amendments" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "proposedById" TEXT NOT NULL,
  "proposedPricePaise" INTEGER,
  "proposedDeadline" TIMESTAMP(3),
  "proposedConditions" TEXT,
  "reason" TEXT NOT NULL,
  "status" "AmendmentStatus" NOT NULL DEFAULT 'PENDING',
  "respondedById" TEXT,
  "responseNote" TEXT,
  "respondedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "job_agreement_amendments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "job_handover_confirmations" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "HandoverParticipantRole" NOT NULL,
  "paymentMethod" "DirectPaymentMethod" NOT NULL,
  "agreedAmountPaise" INTEGER NOT NULL,
  "handoverConfirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paymentConfirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "job_handover_confirmations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dispute_evidence_attachments" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "uploadedById" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "dispute_evidence_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_warnings" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "issuedById" TEXT NOT NULL,
  "jobId" TEXT,
  "disputeId" TEXT,
  "reason" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'WARNING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_warnings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_no_show_records" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "disputeId" TEXT,
  "recordedById" TEXT NOT NULL,
  "role" "HandoverParticipantRole" NOT NULL,
  "notes" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_no_show_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_blocks" (
  "id" TEXT NOT NULL,
  "blockerId" TEXT NOT NULL,
  "blockedUserId" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id")
);

-- 8. Create Monetisation tables
CREATE TABLE "monetisation_configs" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "launchModeEnabled" BOOLEAN NOT NULL DEFAULT false,
  "clientRequestFeePaise" INTEGER NOT NULL DEFAULT 500,
  "makerWeeklyPricePaise" INTEGER,
  "notes" TEXT,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "monetisation_configs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "plan_definitions" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "roleScope" "PlanRoleScope" NOT NULL,
  "billingKind" "PlanBillingKind" NOT NULL,
  "pricePaise" INTEGER,
  "durationDays" INTEGER,
  "isDefined" BOOLEAN NOT NULL DEFAULT true,
  "isAvailableForPurchase" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "plan_definitions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_plan_subscriptions" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "roleScope" "PlanRoleScope" NOT NULL,
  "status" "PlanSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "paymentStatus" "PlanPaymentStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "renewalEnabled" BOOLEAN NOT NULL DEFAULT false,
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "user_plan_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_plan_histories" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "roleScope" "PlanRoleScope" NOT NULL,
  "eventType" TEXT NOT NULL,
  "priceSnapshotPaise" INTEGER,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_plan_histories_pkey" PRIMARY KEY ("id")
);

-- 9. Indexes & constraints
CREATE INDEX "job_agreement_amendments_jobId_status_createdAt_idx"
  ON "job_agreement_amendments"("jobId", "status", "createdAt");

CREATE UNIQUE INDEX "job_agreement_amendments_one_pending_per_job_key"
  ON "job_agreement_amendments" ("jobId")
  WHERE "status" = 'PENDING';

CREATE UNIQUE INDEX "job_handover_confirmations_jobId_userId_key"
  ON "job_handover_confirmations"("jobId", "userId");

CREATE INDEX "job_handover_confirmations_jobId_role_idx"
  ON "job_handover_confirmations"("jobId", "role");

CREATE UNIQUE INDEX "dispute_evidence_attachments_storageKey_key"
  ON "dispute_evidence_attachments"("storageKey");

CREATE INDEX "dispute_evidence_attachments_disputeId_createdAt_idx"
  ON "dispute_evidence_attachments"("disputeId", "createdAt");

CREATE INDEX "user_warnings_userId_createdAt_idx"
  ON "user_warnings"("userId", "createdAt");

CREATE INDEX "user_no_show_records_userId_createdAt_idx"
  ON "user_no_show_records"("userId", "createdAt");

CREATE INDEX "user_no_show_records_jobId_idx"
  ON "user_no_show_records"("jobId");

CREATE UNIQUE INDEX "user_blocks_blockerId_blockedUserId_key"
  ON "user_blocks"("blockerId", "blockedUserId");

CREATE INDEX "user_blocks_blockedUserId_idx"
  ON "user_blocks"("blockedUserId");

CREATE UNIQUE INDEX "plan_definitions_code_key"
  ON "plan_definitions"("code");

CREATE INDEX "plan_definitions_roleScope_billingKind_idx"
  ON "plan_definitions"("roleScope", "billingKind");

CREATE INDEX "user_plan_subscriptions_userId_roleScope_status_idx"
  ON "user_plan_subscriptions"("userId", "roleScope", "status");

CREATE INDEX "user_plan_subscriptions_expiresAt_idx"
  ON "user_plan_subscriptions"("expiresAt");

CREATE INDEX "user_plan_histories_userId_createdAt_idx"
  ON "user_plan_histories"("userId", "createdAt");

-- 10. Foreign Keys
ALTER TABLE "job_agreement_amendments"
  ADD CONSTRAINT "job_agreement_amendments_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_agreement_amendments"
  ADD CONSTRAINT "job_agreement_amendments_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_agreement_amendments"
  ADD CONSTRAINT "job_agreement_amendments_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "job_handover_confirmations"
  ADD CONSTRAINT "job_handover_confirmations_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_handover_confirmations"
  ADD CONSTRAINT "job_handover_confirmations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dispute_evidence_attachments"
  ADD CONSTRAINT "dispute_evidence_attachments_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dispute_evidence_attachments"
  ADD CONSTRAINT "dispute_evidence_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_warnings"
  ADD CONSTRAINT "user_warnings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_warnings"
  ADD CONSTRAINT "user_warnings_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_warnings"
  ADD CONSTRAINT "user_warnings_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_warnings"
  ADD CONSTRAINT "user_warnings_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "user_no_show_records"
  ADD CONSTRAINT "user_no_show_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_no_show_records"
  ADD CONSTRAINT "user_no_show_records_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_no_show_records"
  ADD CONSTRAINT "user_no_show_records_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_no_show_records"
  ADD CONSTRAINT "user_no_show_records_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_blocks"
  ADD CONSTRAINT "user_blocks_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_blocks"
  ADD CONSTRAINT "user_blocks_blockedUserId_fkey" FOREIGN KEY ("blockedUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "monetisation_configs"
  ADD CONSTRAINT "monetisation_configs_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "user_plan_subscriptions"
  ADD CONSTRAINT "user_plan_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_plan_subscriptions"
  ADD CONSTRAINT "user_plan_subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plan_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_plan_histories"
  ADD CONSTRAINT "user_plan_histories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_plan_histories"
  ADD CONSTRAINT "user_plan_histories_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plan_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 11. Backfill existing JobAgreement requirementsSnapshot safely from AssignmentRequest description
UPDATE "job_agreements" ja
SET "requirementsSnapshot" = ar."description",
    "additionalConditions" = ar."additionalInstructions"
FROM "assignment_requests" ar
WHERE ja."assignmentRequestId" = ar."id"
  AND ja."requirementsSnapshot" IS NULL;
