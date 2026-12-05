-- AlterTable
ALTER TABLE "email_verification_tokens" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 0;
