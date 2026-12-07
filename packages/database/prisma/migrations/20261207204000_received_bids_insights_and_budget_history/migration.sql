-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BID_REJECTED';
ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_UPDATED';

-- AlterTable
ALTER TABLE "assignment_requests" ADD COLUMN "originalBudgetPaise" INTEGER;

-- Backfill originalBudgetPaise from existing budgetPaise for existing requests
UPDATE "assignment_requests"
SET "originalBudgetPaise" = "budgetPaise"
WHERE "originalBudgetPaise" IS NULL;

-- CreateTable
CREATE TABLE "assignment_budget_history" (
    "id" TEXT NOT NULL,
    "assignmentRequestId" TEXT NOT NULL,
    "previousBudgetPaise" INTEGER NOT NULL,
    "newBudgetPaise" INTEGER NOT NULL,
    "changedById" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_budget_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignment_budget_history_assignmentRequestId_createdAt_idx" ON "assignment_budget_history"("assignmentRequestId", "createdAt");

-- CreateIndex
CREATE INDEX "assignment_budget_history_changedById_idx" ON "assignment_budget_history"("changedById");

-- AddForeignKey
ALTER TABLE "assignment_budget_history" ADD CONSTRAINT "assignment_budget_history_assignmentRequestId_fkey" FOREIGN KEY ("assignmentRequestId") REFERENCES "assignment_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_budget_history" ADD CONSTRAINT "assignment_budget_history_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
