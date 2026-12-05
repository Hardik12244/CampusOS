-- CreateEnum
CREATE TYPE "BidStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "JobAgreementStatus" AS ENUM ('ACTIVE');

-- AlterEnum
ALTER TYPE "AssignmentRequestStatus" ADD VALUE 'AWARDED';

-- AlterTable
ALTER TABLE "assignment_requests" ADD COLUMN     "awardedAt" TIMESTAMP(3),
ADD COLUMN     "selectedProviderId" TEXT;

-- CreateTable
CREATE TABLE "bids" (
    "id" TEXT NOT NULL,
    "assignmentRequestId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "proposedPricePaise" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "status" "BidStatus" NOT NULL DEFAULT 'PENDING',
    "withdrawnAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bids_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_agreements" (
    "id" TEXT NOT NULL,
    "assignmentRequestId" TEXT NOT NULL,
    "acceptedBidId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "agreedPricePaise" INTEGER NOT NULL,
    "agreedDeadline" TIMESTAMP(3) NOT NULL,
    "status" "JobAgreementStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bids_assignmentRequestId_status_createdAt_idx" ON "bids"("assignmentRequestId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "bids_providerId_status_createdAt_idx" ON "bids"("providerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "bids_collegeId_status_idx" ON "bids"("collegeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "job_agreements_assignmentRequestId_key" ON "job_agreements"("assignmentRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "job_agreements_acceptedBidId_key" ON "job_agreements"("acceptedBidId");

-- CreateIndex
CREATE INDEX "job_agreements_requesterId_status_createdAt_idx" ON "job_agreements"("requesterId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "job_agreements_providerId_status_createdAt_idx" ON "job_agreements"("providerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "job_agreements_collegeId_status_idx" ON "job_agreements"("collegeId", "status");

-- CreateIndex
CREATE INDEX "assignment_requests_selectedProviderId_idx" ON "assignment_requests"("selectedProviderId");

-- AddForeignKey
ALTER TABLE "assignment_requests" ADD CONSTRAINT "assignment_requests_selectedProviderId_fkey" FOREIGN KEY ("selectedProviderId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_assignmentRequestId_fkey" FOREIGN KEY ("assignmentRequestId") REFERENCES "assignment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_assignmentRequestId_fkey" FOREIGN KEY ("assignmentRequestId") REFERENCES "assignment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_acceptedBidId_fkey" FOREIGN KEY ("acceptedBidId") REFERENCES "bids"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Phase 4 PostgreSQL Concurrency & Integrity Invariants:
-- 1. Enforce at most one active (PENDING or ACCEPTED) bid per provider on a request,
--    preserving historical WITHDRAWN / REJECTED bids for auditability.
CREATE UNIQUE INDEX "bids_one_active_bid_per_provider_request_key"
ON "bids"("assignmentRequestId", "providerId")
WHERE "status" IN ('PENDING', 'ACCEPTED');

-- 2. Enforce at most one ACCEPTED bid per assignment request at the database level.
CREATE UNIQUE INDEX "bids_one_accepted_bid_per_request_key"
ON "bids"("assignmentRequestId")
WHERE "status" = 'ACCEPTED';

-- 3. Enforce positive integer money values at the database level.
ALTER TABLE "bids" ADD CONSTRAINT "bids_proposedPricePaise_positive_chk" CHECK ("proposedPricePaise" > 0);
ALTER TABLE "job_agreements" ADD CONSTRAINT "job_agreements_agreedPricePaise_positive_chk" CHECK ("agreedPricePaise" > 0);
