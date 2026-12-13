-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "VendorAccountType" AS ENUM ('UPI', 'BANK');

-- CreateEnum
CREATE TYPE "VendorStatus" AS ENUM ('PENDING', 'ACTIVE', 'ACTION_REQUIRED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "SplitOrderStatus" AS ENUM ('NOT_REQUESTED', 'PENDING_SPLIT', 'SPLIT_CREATED', 'SETTLEMENT_INITIATED', 'SETTLED', 'FAILED', 'REVERSED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'PAYMENT_CONFIRMED';
ALTER TYPE "NotificationType" ADD VALUE 'SETTLEMENT_UPDATED';
ALTER TYPE "NotificationType" ADD VALUE 'REFUND_UPDATED';

-- CreateTable
CREATE TABLE "maker_payout_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cashfreeVendorId" TEXT NOT NULL,
    "accountType" "VendorAccountType" NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "upiVpa" TEXT,
    "bankAccountLast4" TEXT,
    "bankIfsc" TEXT,
    "accountHolderName" TEXT NOT NULL,
    "scheduleOption" INTEGER NOT NULL DEFAULT 1,
    "status" "VendorStatus" NOT NULL DEFAULT 'PENDING',
    "isSandboxVendor" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" TIMESTAMP(3),
    "rawResponse" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "maker_payout_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_payment_orders" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "cfOrderId" TEXT,
    "cfPaymentId" TEXT,
    "paymentSessionId" TEXT,
    "payerId" TEXT NOT NULL,
    "payeeId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "grossAmountPaise" INTEGER NOT NULL,
    "platformFeeBps" INTEGER NOT NULL,
    "platformFeePaise" INTEGER NOT NULL,
    "makerSharePaise" INTEGER NOT NULL,
    "refundedAmountPaise" INTEGER NOT NULL DEFAULT 0,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "splitStatus" "SplitOrderStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "isSandbox" BOOLEAN NOT NULL DEFAULT true,
    "paidAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "rawLastResponse" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_split_settlements" (
    "id" TEXT NOT NULL,
    "paymentOrderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "splitAmountPaise" INTEGER NOT NULL,
    "commissionAmountPaise" INTEGER NOT NULL,
    "splitMode" TEXT NOT NULL DEFAULT 'AFTER_PAYMENT',
    "settlementId" TEXT,
    "utr" TEXT,
    "settlementStatus" "SplitOrderStatus" NOT NULL DEFAULT 'PENDING_SPLIT',
    "settledAmountPaise" INTEGER,
    "serviceChargePaise" INTEGER,
    "serviceTaxPaise" INTEGER,
    "settlementEligibilityAt" TIMESTAMP(3),
    "settlementInitiatedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "rawLastPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_split_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_refunds" (
    "id" TEXT NOT NULL,
    "paymentOrderId" TEXT NOT NULL,
    "refundId" TEXT NOT NULL,
    "cfRefundId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "sandboxSimulationStatus" TEXT,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "refundArn" TEXT,
    "initiatedById" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "rawLastPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cashfree_webhook_events" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "orderId" TEXT,
    "vendorId" TEXT,
    "signatureVerified" BOOLEAN NOT NULL,
    "processedAt" TIMESTAMP(3),
    "processingError" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cashfree_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "maker_payout_accounts_userId_key" ON "maker_payout_accounts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "maker_payout_accounts_cashfreeVendorId_key" ON "maker_payout_accounts"("cashfreeVendorId");

-- CreateIndex
CREATE INDEX "maker_payout_accounts_status_idx" ON "maker_payout_accounts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "job_payment_orders_orderId_key" ON "job_payment_orders"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "job_payment_orders_cfOrderId_key" ON "job_payment_orders"("cfOrderId");

-- CreateIndex
CREATE INDEX "job_payment_orders_jobId_status_idx" ON "job_payment_orders"("jobId", "status");

-- CreateIndex
CREATE INDEX "job_payment_orders_payerId_createdAt_idx" ON "job_payment_orders"("payerId", "createdAt");

-- CreateIndex
CREATE INDEX "job_payment_orders_payeeId_status_createdAt_idx" ON "job_payment_orders"("payeeId", "status", "createdAt");

-- Prevent multiple paid/refunded payment orders for the same job
CREATE UNIQUE INDEX "job_payment_orders_one_settled_payment_per_job_key"
ON "job_payment_orders"("jobId")
WHERE "status" IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateIndex
CREATE UNIQUE INDEX "job_split_settlements_paymentOrderId_key" ON "job_split_settlements"("paymentOrderId");

-- CreateIndex
CREATE INDEX "job_split_settlements_vendorId_settlementStatus_idx" ON "job_split_settlements"("vendorId", "settlementStatus");

-- CreateIndex
CREATE INDEX "job_split_settlements_settlementId_idx" ON "job_split_settlements"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "job_refunds_refundId_key" ON "job_refunds"("refundId");

-- CreateIndex
CREATE UNIQUE INDEX "job_refunds_cfRefundId_key" ON "job_refunds"("cfRefundId");

-- CreateIndex
CREATE INDEX "job_refunds_paymentOrderId_status_idx" ON "job_refunds"("paymentOrderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cashfree_webhook_events_eventKey_key" ON "cashfree_webhook_events"("eventKey");

-- CreateIndex
CREATE INDEX "cashfree_webhook_events_eventType_createdAt_idx" ON "cashfree_webhook_events"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "cashfree_webhook_events_orderId_idx" ON "cashfree_webhook_events"("orderId");

-- AddForeignKey
ALTER TABLE "maker_payout_accounts" ADD CONSTRAINT "maker_payout_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_payment_orders" ADD CONSTRAINT "job_payment_orders_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_payment_orders" ADD CONSTRAINT "job_payment_orders_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_payment_orders" ADD CONSTRAINT "job_payment_orders_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_split_settlements" ADD CONSTRAINT "job_split_settlements_paymentOrderId_fkey" FOREIGN KEY ("paymentOrderId") REFERENCES "job_payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_refunds" ADD CONSTRAINT "job_refunds_paymentOrderId_fkey" FOREIGN KEY ("paymentOrderId") REFERENCES "job_payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_refunds" ADD CONSTRAINT "job_refunds_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
