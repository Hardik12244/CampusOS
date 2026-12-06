-- CreateEnum
CREATE TYPE "ConversationType" AS ENUM ('DIRECT', 'JOB', 'PRODUCT');

-- CreateEnum
CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'FILE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('NEW_MESSAGE', 'BID_RECEIVED', 'BID_ACCEPTED', 'JOB_STARTED', 'DELIVERABLE_SUBMITTED', 'REVISION_REQUESTED', 'JOB_COMPLETED', 'JOB_CANCELLED', 'CANCELLATION_REQUESTED', 'CANCELLATION_REJECTED', 'REVIEW_RECEIVED', 'SYSTEM_ANNOUNCEMENT');

-- CreateTable
CREATE TABLE "conversations" (
    "id" TEXT NOT NULL,
    "type" "ConversationType" NOT NULL,
    "collegeId" TEXT NOT NULL,
    "directPairKey" TEXT,
    "jobAgreementId" TEXT,
    "productListingId" TEXT,
    "productContextTitle" TEXT,
    "lastMessageId" TEXT,
    "lastMessagePreview" TEXT,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_participants" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastReadMessageId" TEXT,
    "lastReadAt" TIMESTAMP(3),
    "lastEmailedAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT,
    "type" "MessageType" NOT NULL DEFAULT 'TEXT',
    "body" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_attachments" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "isImage" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "actionUrl" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_directPairKey_key" ON "conversations"("directPairKey");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_jobAgreementId_key" ON "conversations"("jobAgreementId");

-- CreateIndex
CREATE INDEX "conversations_type_lastMessageAt_idx" ON "conversations"("type", "lastMessageAt");

-- CreateIndex
CREATE INDEX "conversations_collegeId_type_lastMessageAt_idx" ON "conversations"("collegeId", "type", "lastMessageAt");

-- CreateIndex
CREATE INDEX "conversations_productListingId_idx" ON "conversations"("productListingId");

-- CreateIndex
CREATE INDEX "conversation_participants_userId_unreadCount_idx" ON "conversation_participants"("userId", "unreadCount");

-- CreateIndex
CREATE INDEX "conversation_participants_userId_joinedAt_idx" ON "conversation_participants"("userId", "joinedAt");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_participants_conversationId_userId_key" ON "conversation_participants"("conversationId", "userId");

-- CreateIndex
CREATE INDEX "messages_conversationId_createdAt_idx" ON "messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "messages_senderId_createdAt_idx" ON "messages"("senderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "message_attachments_storageKey_key" ON "message_attachments"("storageKey");

-- CreateIndex
CREATE INDEX "message_attachments_messageId_idx" ON "message_attachments"("messageId");

-- CreateIndex
CREATE INDEX "notifications_userId_isRead_createdAt_idx" ON "notifications"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_jobAgreementId_fkey" FOREIGN KEY ("jobAgreementId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill JOB conversations for any existing JobAgreement rows that do not yet have one
INSERT INTO "conversations" (
    "id",
    "type",
    "collegeId",
    "jobAgreementId",
    "createdAt",
    "updatedAt"
)
SELECT
    'conv_job_' || ja."id",
    'JOB'::"ConversationType",
    ja."collegeId",
    ja."id",
    ja."createdAt",
    NOW()
FROM "job_agreements" ja
WHERE NOT EXISTS (
    SELECT 1 FROM "conversations" c WHERE c."jobAgreementId" = ja."id"
);

INSERT INTO "conversation_participants" (
    "id",
    "conversationId",
    "userId",
    "unreadCount",
    "joinedAt"
)
SELECT
    'cp_req_' || ja."id",
    c."id",
    ja."requesterId",
    0,
    ja."createdAt"
FROM "job_agreements" ja
INNER JOIN "conversations" c ON c."jobAgreementId" = ja."id"
ON CONFLICT ("conversationId", "userId") DO NOTHING;

INSERT INTO "conversation_participants" (
    "id",
    "conversationId",
    "userId",
    "unreadCount",
    "joinedAt"
)
SELECT
    'cp_prov_' || ja."id",
    c."id",
    ja."providerId",
    0,
    ja."createdAt"
FROM "job_agreements" ja
INNER JOIN "conversations" c ON c."jobAgreementId" = ja."id"
ON CONFLICT ("conversationId", "userId") DO NOTHING;
