-- CreateEnum
CREATE TYPE "AssignmentCategory" AS ENUM ('HANDWRITTEN_ASSIGNMENTS', 'ASSIGNMENT_WRITING_FORMATTING', 'PRACTICAL_FILES', 'PROJECT_DOCUMENTATION', 'PRESENTATIONS_PPTS', 'NOTES_PREPARATION', 'TUTORING_SUBJECT_ASSISTANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "AssignmentRequestStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED', 'DELETED');

-- CreateTable
CREATE TABLE "assignment_requests" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "additionalInstructions" TEXT,
    "category" "AssignmentCategory" NOT NULL,
    "budgetPaise" INTEGER NOT NULL,
    "isBudgetFlexible" BOOLEAN NOT NULL DEFAULT false,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" "AssignmentRequestStatus" NOT NULL DEFAULT 'OPEN',
    "requesterId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "assignment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_attachments" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignment_requests_collegeId_status_createdAt_idx" ON "assignment_requests"("collegeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "assignment_requests_collegeId_status_category_idx" ON "assignment_requests"("collegeId", "status", "category");

-- CreateIndex
CREATE INDEX "assignment_requests_collegeId_status_deadline_idx" ON "assignment_requests"("collegeId", "status", "deadline");

-- CreateIndex
CREATE INDEX "assignment_requests_collegeId_status_budgetPaise_idx" ON "assignment_requests"("collegeId", "status", "budgetPaise");

-- CreateIndex
CREATE INDEX "assignment_requests_requesterId_status_createdAt_idx" ON "assignment_requests"("requesterId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_attachments_storageKey_key" ON "assignment_attachments"("storageKey");

-- CreateIndex
CREATE INDEX "assignment_attachments_requestId_idx" ON "assignment_attachments"("requestId");

-- AddForeignKey
ALTER TABLE "assignment_requests" ADD CONSTRAINT "assignment_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_requests" ADD CONSTRAINT "assignment_requests_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_attachments" ADD CONSTRAINT "assignment_attachments_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "assignment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
