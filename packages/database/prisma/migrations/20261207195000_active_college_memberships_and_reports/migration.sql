-- CreateEnum
CREATE TYPE "CollegeMembershipStatus" AS ENUM ('ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "CollegeMembershipSource" AS ENUM ('SELF_DECLARED', 'EMAIL_DOMAIN', 'ADMIN_ASSIGNED');

-- CreateEnum
CREATE TYPE "CollegeMembershipReportStatus" AS ENUM ('OPEN', 'REVIEWED', 'DISMISSED');

-- DropIndex
DROP INDEX "college_memberships_userId_idx";

-- AlterTable
ALTER TABLE "college_memberships" ADD COLUMN     "removalReason" TEXT,
ADD COLUMN     "removedAt" TIMESTAMP(3),
ADD COLUMN     "source" "CollegeMembershipSource" NOT NULL DEFAULT 'SELF_DECLARED',
ADD COLUMN     "status" "CollegeMembershipStatus" NOT NULL DEFAULT 'ACTIVE';

-- Migrate existing PENDING / VERIFIED / REJECTED memberships safely
UPDATE "college_memberships"
SET
  "status" = CASE
    WHEN "verificationStatus" = 'REJECTED' THEN 'REMOVED'::"CollegeMembershipStatus"
    ELSE 'ACTIVE'::"CollegeMembershipStatus"
  END,
  "source" = CASE
    WHEN "verificationStatus" = 'VERIFIED' AND "verifiedAt" IS NOT NULL THEN 'EMAIL_DOMAIN'::"CollegeMembershipSource"
    ELSE 'SELF_DECLARED'::"CollegeMembershipSource"
  END,
  "removedAt" = CASE
    WHEN "verificationStatus" = 'REJECTED' THEN CURRENT_TIMESTAMP
    ELSE NULL
  END;

-- CreateTable
CREATE TABLE "college_membership_reports" (
    "id" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "reportedUserId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CollegeMembershipReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "college_membership_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "college_membership_reports_collegeId_status_idx" ON "college_membership_reports"("collegeId", "status");

-- CreateIndex
CREATE INDEX "college_membership_reports_reportedUserId_collegeId_idx" ON "college_membership_reports"("reportedUserId", "collegeId");

-- CreateIndex
CREATE INDEX "college_membership_reports_reporterUserId_reportedUserId_co_idx" ON "college_membership_reports"("reporterUserId", "reportedUserId", "collegeId");

-- CreateIndex
CREATE INDEX "college_memberships_userId_status_idx" ON "college_memberships"("userId", "status");

-- CreateIndex
CREATE INDEX "college_memberships_collegeId_status_idx" ON "college_memberships"("collegeId", "status");

-- AddForeignKey
ALTER TABLE "college_membership_reports" ADD CONSTRAINT "college_membership_reports_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "college_membership_reports" ADD CONSTRAINT "college_membership_reports_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "college_membership_reports" ADD CONSTRAINT "college_membership_reports_resolvedByUserId_fkey" FOREIGN KEY ("resolvedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "college_membership_reports" ADD CONSTRAINT "college_membership_reports_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
