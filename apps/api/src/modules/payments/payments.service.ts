import crypto from "node:crypto";
import {
  AssignmentRequestStatus,
  JobStatus,
  NotificationType,
  PaymentStatus,
  PlatformRole,
  Prisma,
  RefundStatus,
  SplitOrderStatus,
  VendorAccountType,
  VendorStatus,
  getPrismaClient,
  type JobPaymentOrder,
  type JobRefund,
  type JobSplitSettlement,
  type MakerPayoutAccount,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { logger } from "../../utils/logger.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import { getCashfreeGateway, type SandboxSettlementSimStatus } from "./cashfree.client.js";
import {
  calculateSplitAmounts,
  cashfreeRupeesToPaise,
  paiseToCashfreeRupees,
} from "./payments.math.js";
import type {
  CreateJobOrderInput,
  CreateRefundInput,
  UpsertVendorAccountInput,
} from "./payments.schemas.js";

const ORDER_INCLUDE = {
  splitSettlement: true,
  refunds: {
    orderBy: [{ createdAt: "desc" as const }],
  },
} satisfies Prisma.JobPaymentOrderInclude;

type FullOrderRow = JobPaymentOrder & {
  splitSettlement: JobSplitSettlement | null;
  refunds: JobRefund[];
};

const EARNINGS_ORDER_INCLUDE = {
  ...ORDER_INCLUDE,
  job: {
    select: {
      id: true,
      jobStatus: true,
      agreedPricePaise: true,
      agreedDeadline: true,
      assignmentRequest: {
        select: {
          id: true,
          title: true,
          category: true,
        },
      },
      requester: {
        select: {
          id: true,
          profile: {
            select: {
              fullName: true,
              username: true,
              profileImageUrl: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.JobPaymentOrderInclude;

function mapVendorStatus(rawStatus: unknown): VendorStatus {
  const s = typeof rawStatus === "string" ? rawStatus.trim().toUpperCase() : "";
  switch (s) {
    case "ACTIVE":
    case "VERIFIED":
      return VendorStatus.ACTIVE;
    case "BLOCKED":
    case "DELETED":
      return VendorStatus.BLOCKED;
    case "ACTION_REQUIRED":
    case "INACTIVE":
      return VendorStatus.ACTION_REQUIRED;
    default:
      return VendorStatus.PENDING;
  }
}

function mapRefundStatus(rawStatus: unknown): RefundStatus {
  const s = typeof rawStatus === "string" ? rawStatus.trim().toUpperCase() : "";
  switch (s) {
    case "SUCCESS":
      return RefundStatus.SUCCESS;
    case "FAILED":
      return RefundStatus.FAILED;
    case "CANCELLED":
      return RefundStatus.CANCELLED;
    default:
      return RefundStatus.PENDING;
  }
}

function toInputJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? {})) as Prisma.InputJsonValue;
}

function asOptionalIdString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function serializePayoutAccount(row: MakerPayoutAccount) {
  return {
    id: row.id,
    userId: row.userId,
    cashfreeVendorId: row.cashfreeVendorId,
    accountType: row.accountType,
    displayName: row.displayName,
    email: row.email,
    phone: row.phone,
    upiVpa: row.upiVpa,
    bankAccountLast4: row.bankAccountLast4,
    bankIfsc: row.bankIfsc,
    accountHolderName: row.accountHolderName,
    scheduleOption: row.scheduleOption,
    status: row.status,
    isSandboxVendor: row.isSandboxVendor,
    lastSyncedAt: row.lastSyncedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeSplit(row: JobSplitSettlement) {
  return {
    id: row.id,
    paymentOrderId: row.paymentOrderId,
    vendorId: row.vendorId,
    splitAmountPaise: row.splitAmountPaise,
    commissionAmountPaise: row.commissionAmountPaise,
    splitMode: row.splitMode,
    settlementId: row.settlementId,
    utr: row.utr,
    settlementStatus: row.settlementStatus,
    settledAmountPaise: row.settledAmountPaise,
    serviceChargePaise: row.serviceChargePaise,
    serviceTaxPaise: row.serviceTaxPaise,
    settlementEligibilityAt: row.settlementEligibilityAt,
    settlementInitiatedAt: row.settlementInitiatedAt,
    settledAt: row.settledAt,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeRefund(row: JobRefund) {
  return {
    id: row.id,
    paymentOrderId: row.paymentOrderId,
    refundId: row.refundId,
    cfRefundId: row.cfRefundId,
    amountPaise: row.amountPaise,
    reason: row.reason,
    sandboxSimulationStatus: row.sandboxSimulationStatus,
    status: row.status,
    refundArn: row.refundArn,
    initiatedById: row.initiatedById,
    processedAt: row.processedAt,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeOrder(row: FullOrderRow) {
  return {
    id: row.id,
    jobId: row.jobId,
    orderId: row.orderId,
    cfOrderId: row.cfOrderId,
    cfPaymentId: row.cfPaymentId,
    paymentSessionId: row.paymentSessionId,
    payerId: row.payerId,
    payeeId: row.payeeId,
    currency: row.currency,
    grossAmountPaise: row.grossAmountPaise,
    platformFeeBps: row.platformFeeBps,
    platformFeePaise: row.platformFeePaise,
    makerSharePaise: row.makerSharePaise,
    refundedAmountPaise: row.refundedAmountPaise,
    status: row.status,
    splitStatus: row.splitStatus,
    isSandbox: row.isSandbox,
    paidAt: row.paidAt,
    expiresAt: row.expiresAt,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    splitSettlement: row.splitSettlement ? serializeSplit(row.splitSettlement) : null,
    refunds: row.refunds.map(serializeRefund),
  };
}

async function assertAuthorizedJobParticipant(
  jobId: string,
  auth: AuthContext,
  options: { allowAdmin?: boolean } = {},
) {
  const prisma = getPrismaClient();
  const job = await prisma.jobAgreement.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      requesterId: true,
      providerId: true,
      collegeId: true,
      agreedPricePaise: true,
      agreedDeadline: true,
      jobStatus: true,
      assignmentRequest: {
        select: {
          id: true,
          title: true,
          status: true,
          deletedAt: true,
        },
      },
      requester: {
        select: {
          id: true,
          email: true,
          profile: { select: { fullName: true, username: true } },
        },
      },
      provider: {
        select: {
          id: true,
          email: true,
          profile: { select: { fullName: true, username: true } },
          payoutAccount: true,
        },
      },
    },
  });

  if (
    !job ||
    job.assignmentRequest.deletedAt !== null ||
    job.assignmentRequest.status === AssignmentRequestStatus.DELETED
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  const isAdmin =
    Boolean(options.allowAdmin) && auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  const isParticipant = job.requesterId === auth.user.id || job.providerId === auth.user.id;

  if (!isAdmin && (!isParticipant || !hasCollegeAccess(auth, job.collegeId))) {
    throw new AppError(404, "JOB_NOT_FOUND", "Job not found");
  }

  return job;
}

async function assertOrderAccess(orderId: string, auth: AuthContext) {
  const prisma = getPrismaClient();
  const order = await prisma.jobPaymentOrder.findUnique({
    where: { orderId },
    include: {
      ...ORDER_INCLUDE,
      job: {
        select: {
          id: true,
          collegeId: true,
          jobStatus: true,
          assignmentRequest: { select: { title: true, deletedAt: true } },
        },
      },
    },
  });

  if (!order || order.job.assignmentRequest.deletedAt !== null) {
    throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found");
  }

  const isAdmin = auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  const isParticipant = order.payerId === auth.user.id || order.payeeId === auth.user.id;
  if (!isAdmin && (!isParticipant || !hasCollegeAccess(auth, order.job.collegeId))) {
    throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found");
  }

  return order;
}

export function getCashfreeSandboxStatus() {
  const gateway = getCashfreeGateway();
  return {
    environment: env.cashfree.environment,
    sandboxOnly: true,
    baseUrl: env.cashfree.baseUrl,
    apiVersion: env.cashfree.apiVersion,
    platformFeeBps: env.cashfree.platformFeeBps,
    configured: gateway.isConfigured(),
    limitations: [
      "Sandbox mode only — no real money movement or live bank settlements.",
      "Hold-until-client-approval relies on Split After Payment (~2-day default window) or deferred settlements (45-day max cap) and requires live marketplace underwriting and vendor KYC approval in production.",
    ],
  };
}

export async function enableSandboxEasySplitForTesting() {
  const gateway = getCashfreeGateway();
  const res = await gateway.enableSandboxEasySplit();
  return { sandboxResponse: res };
}

export async function fetchSandboxEasySplitStatus() {
  const gateway = getCashfreeGateway();
  const res = await gateway.getSandboxEasySplitStatus();
  return { sandboxResponse: res };
}

export async function getMyPayoutAccount(userId: string) {
  const prisma = getPrismaClient();
  const account = await prisma.makerPayoutAccount.findUnique({
    where: { userId },
  });
  return {
    payoutAccount: account ? serializePayoutAccount(account) : null,
  };
}

export async function upsertMyPayoutAccount(params: {
  auth: AuthContext;
  input: UpsertVendorAccountInput;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const userId = params.auth.user.id;
  const existing = await prisma.makerPayoutAccount.findUnique({
    where: { userId },
  });

  const vendorId =
    existing?.cashfreeVendorId ?? `cosv_${userId.replace(/[^a-zA-Z0-9_]/g, "")}`.slice(0, 48);

  const kycEntry = {
    account_type: "Individual",
    pan: params.input.pan ?? "ABCDE1234F",
  };
  const upiEntry =
    params.input.accountType === "UPI"
      ? {
          vpa: params.input.upiVpa!,
          account_holder: params.input.accountHolderName,
        }
      : undefined;
  const bankEntry =
    params.input.accountType === "BANK"
      ? {
          account_number: params.input.bankAccountNumber!,
          account_holder: params.input.accountHolderName,
          ifsc: params.input.bankIfsc!,
        }
      : undefined;

  const createPayload = {
    vendor_id: vendorId,
    status: "ACTIVE",
    name: params.input.accountHolderName,
    email: params.auth.user.email,
    phone: params.input.phone,
    verify_account: false,
    dashboard_access: false,
    schedule_option: params.input.scheduleOption,
    ...(upiEntry ? { upi: upiEntry } : {}),
    ...(bankEntry ? { bank: bankEntry } : {}),
    kyc_details: kycEntry,
  };

  const updatePayload = {
    status: "ACTIVE",
    name: params.input.accountHolderName,
    email: params.auth.user.email,
    phone: params.input.phone,
    verify_account: false,
    dashboard_access: false,
    schedule_option: params.input.scheduleOption,
    ...(upiEntry ? { upi: [upiEntry] } : {}),
    ...(bankEntry ? { bank: [bankEntry] } : {}),
    kyc_details: [kycEntry],
  };

  let cashfreeRes: Record<string, unknown>;
  if (existing) {
    cashfreeRes = await gateway.updateVendor(vendorId, updatePayload);
  } else {
    try {
      cashfreeRes = await gateway.createVendor(createPayload);
    } catch (error) {
      // If vendor already exists remotely in sandbox (e.g. from prior run), update cleanly
      if (error instanceof AppError && error.message.toLowerCase().includes("already")) {
        cashfreeRes = await gateway.updateVendor(vendorId, updatePayload);
      } else {
        throw error;
      }
    }
  }

  let vendorStatus = mapVendorStatus(cashfreeRes.status ?? "ACTIVE");
  try {
    const fetched = await gateway.fetchVendor(vendorId);
    vendorStatus = mapVendorStatus(fetched.status ?? cashfreeRes.status ?? "ACTIVE");
    cashfreeRes = { ...cashfreeRes, fetched };
  } catch {
    // Keep create/update response status when immediate fetch is pending
  }

  const saved = await prisma.makerPayoutAccount.upsert({
    where: { userId },
    create: {
      userId,
      cashfreeVendorId: vendorId,
      accountType:
        params.input.accountType === "UPI" ? VendorAccountType.UPI : VendorAccountType.BANK,
      displayName: params.input.accountHolderName,
      email: params.auth.user.email,
      phone: params.input.phone,
      upiVpa: params.input.accountType === "UPI" ? params.input.upiVpa! : null,
      bankAccountLast4:
        params.input.accountType === "BANK" ? params.input.bankAccountNumber!.slice(-4) : null,
      bankIfsc: params.input.accountType === "BANK" ? params.input.bankIfsc! : null,
      accountHolderName: params.input.accountHolderName,
      scheduleOption: params.input.scheduleOption,
      status: vendorStatus,
      isSandboxVendor: true,
      lastSyncedAt: new Date(),
      rawResponse: toInputJson(cashfreeRes),
    },
    update: {
      accountType:
        params.input.accountType === "UPI" ? VendorAccountType.UPI : VendorAccountType.BANK,
      displayName: params.input.accountHolderName,
      email: params.auth.user.email,
      phone: params.input.phone,
      upiVpa: params.input.accountType === "UPI" ? params.input.upiVpa! : null,
      bankAccountLast4:
        params.input.accountType === "BANK" ? params.input.bankAccountNumber!.slice(-4) : null,
      bankIfsc: params.input.accountType === "BANK" ? params.input.bankIfsc! : null,
      accountHolderName: params.input.accountHolderName,
      scheduleOption: params.input.scheduleOption,
      status: vendorStatus,
      lastSyncedAt: new Date(),
      rawResponse: toInputJson(cashfreeRes),
    },
  });

  return {
    payoutAccount: serializePayoutAccount(saved),
  };
}

export async function syncMyPayoutAccount(userId: string) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const existing = await prisma.makerPayoutAccount.findUnique({ where: { userId } });

  if (!existing) {
    throw new AppError(404, "VENDOR_NOT_FOUND", "No Easy Split payout account is linked yet");
  }

  const fetched = await gateway.fetchVendor(existing.cashfreeVendorId);
  const updated = await prisma.makerPayoutAccount.update({
    where: { id: existing.id },
    data: {
      status: mapVendorStatus(fetched.status),
      lastSyncedAt: new Date(),
      rawResponse: toInputJson(fetched),
    },
  });

  return { payoutAccount: serializePayoutAccount(updated) };
}

export async function getJobPaymentOverview(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const job = await assertAuthorizedJobParticipant(params.jobId, params.auth, { allowAdmin: true });
  const breakdown = calculateSplitAmounts(job.agreedPricePaise, env.cashfree.platformFeeBps);

  const orders = await prisma.jobPaymentOrder.findMany({
    where: { jobId: job.id },
    orderBy: [{ createdAt: "desc" }],
    include: ORDER_INCLUDE,
  });

  const activeOrder =
    orders.find(
      (o) =>
        o.status === PaymentStatus.PAID ||
        o.status === PaymentStatus.PARTIALLY_REFUNDED ||
        o.status === PaymentStatus.REFUNDED,
    ) ??
    orders[0] ??
    null;

  return {
    sandbox: getCashfreeSandboxStatus(),
    job: {
      id: job.id,
      title: job.assignmentRequest.title,
      jobStatus: job.jobStatus,
      agreedPricePaise: job.agreedPricePaise,
      agreedDeadline: job.agreedDeadline,
      requesterId: job.requesterId,
      providerId: job.providerId,
      viewerRole: job.requesterId === params.auth.user.id ? "REQUESTER" : "PROVIDER",
    },
    breakdown,
    makerPayoutReady: Boolean(
      job.provider.payoutAccount && job.provider.payoutAccount.status === VendorStatus.ACTIVE,
    ),
    makerVendorStatus: job.provider.payoutAccount?.status ?? null,
    activeOrder: activeOrder ? serializeOrder(activeOrder) : null,
    orders: orders.map(serializeOrder),
  };
}

export async function createJobPaymentOrder(params: {
  jobId: string;
  auth: AuthContext;
  input: CreateJobOrderInput;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const job = await assertAuthorizedJobParticipant(params.jobId, params.auth);

  if (job.requesterId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the requester can pay for this job");
  }

  if (job.jobStatus === JobStatus.CANCELLED) {
    throw new AppError(409, "JOB_CANCELLED", "Cannot create a payment order for a cancelled job");
  }

  const existingPaid = await prisma.jobPaymentOrder.findFirst({
    where: {
      jobId: job.id,
      status: {
        in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED, PaymentStatus.REFUNDED],
      },
    },
    include: ORDER_INCLUDE,
  });

  if (existingPaid) {
    throw new AppError(409, "JOB_ALREADY_PAID", "Payment has already been verified for this job");
  }

  const reusablePending = await prisma.jobPaymentOrder.findFirst({
    where: {
      jobId: job.id,
      status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
      grossAmountPaise: job.agreedPricePaise,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    orderBy: [{ createdAt: "desc" }],
    include: ORDER_INCLUDE,
  });

  if (reusablePending && reusablePending.paymentSessionId) {
    return {
      order: serializeOrder(reusablePending),
      reused: true,
    };
  }

  const breakdown = calculateSplitAmounts(job.agreedPricePaise, env.cashfree.platformFeeBps);
  const orderId = `cospay_${job.id.slice(-10)}_${crypto.randomBytes(4).toString("hex")}`.replace(
    /[^a-zA-Z0-9_-]/g,
    "",
  );
  const returnUrl = `${env.appUrl}/jobs/${encodeURIComponent(job.id)}/pay?order_id={order_id}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const canAttachStaticSplit =
    Boolean(params.input.splitAtOrderCreation) &&
    job.provider.payoutAccount?.status === VendorStatus.ACTIVE;
  const vendorId = canAttachStaticSplit ? job.provider.payoutAccount!.cashfreeVendorId : null;

  const cfOrder = await gateway.createOrder(
    {
      order_id: orderId,
      order_amount: paiseToCashfreeRupees(breakdown.grossAmountPaise),
      order_currency: "INR",
      customer_details: {
        customer_id: job.requester.id,
        customer_name: job.requester.profile?.fullName ?? "CampusOS Student",
        customer_email: job.requester.email,
        customer_phone: params.input.customerPhone ?? "9999999999",
      },
      order_meta: {
        return_url: returnUrl,
        ...(env.apiPublicUrl.startsWith("https://")
          ? { notify_url: `${env.apiPublicUrl}/api/webhooks/cashfree` }
          : {}),
      },
      order_expiry_time: expiresAt.toISOString(),
      order_note: `CampusOS sandbox job payment (${job.id})`,
      order_tags: {
        jobId: job.id,
        collegeId: job.collegeId,
        mode: "sandbox",
      },
      ...(canAttachStaticSplit && vendorId
        ? {
            order_splits: [
              {
                vendor_id: vendorId,
                amount: paiseToCashfreeRupees(breakdown.makerSharePaise),
              },
            ],
          }
        : {}),
    },
    orderId,
  );

  const created = await prisma.$transaction(async (tx) => {
    const orderRow = await tx.jobPaymentOrder.create({
      data: {
        jobId: job.id,
        orderId,
        cfOrderId: cfOrder.cf_order_id ? String(cfOrder.cf_order_id) : null,
        paymentSessionId: cfOrder.payment_session_id ?? null,
        payerId: job.requesterId,
        payeeId: job.providerId,
        currency: "INR",
        grossAmountPaise: breakdown.grossAmountPaise,
        platformFeeBps: breakdown.platformFeeBps,
        platformFeePaise: breakdown.platformFeePaise,
        makerSharePaise: breakdown.makerSharePaise,
        status: PaymentStatus.CREATED,
        splitStatus: canAttachStaticSplit
          ? SplitOrderStatus.SPLIT_CREATED
          : SplitOrderStatus.NOT_REQUESTED,
        isSandbox: true,
        expiresAt,
        rawLastResponse: toInputJson(cfOrder),
      },
    });

    if (canAttachStaticSplit && vendorId) {
      await tx.jobSplitSettlement.create({
        data: {
          paymentOrderId: orderRow.id,
          vendorId,
          splitAmountPaise: breakdown.makerSharePaise,
          commissionAmountPaise: breakdown.platformFeePaise,
          splitMode: "STATIC_AT_ORDER",
          settlementStatus: SplitOrderStatus.SPLIT_CREATED,
          rawLastPayload: toInputJson(cfOrder),
        },
      });
    }

    return tx.jobPaymentOrder.findUniqueOrThrow({
      where: { id: orderRow.id },
      include: ORDER_INCLUDE,
    });
  });

  return {
    order: serializeOrder(created),
    reused: false,
  };
}

async function applyVerifiedPaymentTransition(params: {
  orderId: string;
  cfPaymentId?: string | null;
  cfOrderId?: string | null;
  paidAmountPaise: number;
  paidAt?: Date;
  rawPayload: unknown;
}): Promise<{ order: FullOrderRow; newlyPaid: boolean }> {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        jobId: string;
        status: PaymentStatus;
        grossAmountPaise: number;
        payeeId: string;
        splitStatus: SplitOrderStatus;
      }>
    >`
      SELECT "id", "jobId", "status", "grossAmountPaise", "payeeId", "splitStatus"
      FROM "job_payment_orders"
      WHERE "orderId" = ${params.orderId}
      FOR UPDATE
    `;

    const row = locked[0];
    if (!row) {
      throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found");
    }

    if (params.paidAmountPaise !== row.grossAmountPaise) {
      throw new AppError(
        409,
        "PAYMENT_AMOUNT_MISMATCH",
        "Verified Cashfree payment amount does not match the job order amount",
      );
    }

    const alreadyPaid =
      row.status === PaymentStatus.PAID ||
      row.status === PaymentStatus.PARTIALLY_REFUNDED ||
      row.status === PaymentStatus.REFUNDED;

    if (!alreadyPaid) {
      const nextSplitStatus =
        row.splitStatus === SplitOrderStatus.NOT_REQUESTED
          ? SplitOrderStatus.PENDING_SPLIT
          : row.splitStatus;

      await tx.jobPaymentOrder.update({
        where: { id: row.id },
        data: {
          status: PaymentStatus.PAID,
          splitStatus: nextSplitStatus,
          ...(params.cfPaymentId ? { cfPaymentId: params.cfPaymentId } : {}),
          ...(params.cfOrderId ? { cfOrderId: params.cfOrderId } : {}),
          paidAt: params.paidAt ?? new Date(),
          failureReason: null,
          rawLastResponse: toInputJson(params.rawPayload),
        },
      });
    }

    const refreshed = await tx.jobPaymentOrder.findUniqueOrThrow({
      where: { id: row.id },
      include: ORDER_INCLUDE,
    });

    return { order: refreshed, newlyPaid: !alreadyPaid };
  });
}

async function notifyPaymentConfirmed(order: FullOrderRow): Promise<void> {
  const prisma = getPrismaClient();
  const job = await prisma.jobAgreement.findUnique({
    where: { id: order.jobId },
    select: { assignmentRequest: { select: { title: true } } },
  });
  const title = job?.assignmentRequest.title ?? "Assignment job";
  const inr = (order.grossAmountPaise / 100).toLocaleString("en-IN");

  await Promise.allSettled([
    createAndDispatchNotification({
      userId: order.payerId,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: "Sandbox payment verified",
      body: `₹${inr} Cashfree Sandbox payment confirmed for "${title}".`,
      actionUrl: `/jobs/${order.jobId}/pay`,
      entityType: "JOB_PAYMENT",
      entityId: order.orderId,
    }),
    createAndDispatchNotification({
      userId: order.payeeId,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: "Client payment verified",
      body: `₹${inr} Sandbox payment received for "${title}". Easy Split status: ${order.splitStatus}.`,
      actionUrl: `/earnings`,
      entityType: "JOB_PAYMENT",
      entityId: order.orderId,
    }),
  ]);
}

export async function verifyJobPaymentOrder(params: { orderId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  const [cfOrder, cfPayments] = await Promise.all([
    gateway.fetchOrder(order.orderId),
    gateway.fetchOrderPayments(order.orderId),
  ]);

  const successfulPayment = cfPayments.find(
    (p) => (p.payment_status ?? "").toUpperCase() === "SUCCESS",
  );

  if (successfulPayment) {
    const paidAmountPaise = cashfreeRupeesToPaise(
      successfulPayment.payment_amount ?? cfOrder.order_amount,
    );
    const { order: updated, newlyPaid } = await applyVerifiedPaymentTransition({
      orderId: order.orderId,
      cfPaymentId: successfulPayment.cf_payment_id ? String(successfulPayment.cf_payment_id) : null,
      cfOrderId: cfOrder.cf_order_id ? String(cfOrder.cf_order_id) : null,
      paidAmountPaise,
      paidAt: successfulPayment.payment_completion_time
        ? new Date(successfulPayment.payment_completion_time)
        : new Date(),
      rawPayload: { cfOrder, cfPayments },
    });

    if (newlyPaid) {
      await notifyPaymentConfirmed(updated);
    }

    return {
      order: serializeOrder(updated),
      verified: true,
    };
  }

  const latestFailed = cfPayments[0];
  const orderStatusStr = (cfOrder.order_status ?? "").toUpperCase();

  let nextStatus = order.status;
  if (orderStatusStr === "EXPIRED") {
    nextStatus = PaymentStatus.EXPIRED;
  } else if (orderStatusStr === "TERMINATED" || orderStatusStr === "CANCELLED") {
    nextStatus = PaymentStatus.CANCELLED;
  } else if (latestFailed && (latestFailed.payment_status ?? "").toUpperCase() === "FAILED") {
    nextStatus = PaymentStatus.FAILED;
  } else if (latestFailed && (latestFailed.payment_status ?? "").toUpperCase() === "PENDING") {
    nextStatus = PaymentStatus.PENDING;
  }

  const refreshed = await prisma.jobPaymentOrder.update({
    where: { id: order.id },
    data: {
      status: nextStatus,
      ...(cfOrder.cf_order_id ? { cfOrderId: String(cfOrder.cf_order_id) } : {}),
      failureReason:
        latestFailed?.payment_message ??
        (nextStatus === PaymentStatus.FAILED ? "Payment did not succeed" : order.failureReason),
      rawLastResponse: toInputJson({ cfOrder, cfPayments }),
    },
    include: ORDER_INCLUDE,
  });

  return {
    order: serializeOrder(refreshed),
    verified: false,
  };
}

export async function triggerOrderSplit(params: { orderId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  if (order.status !== PaymentStatus.PAID && order.status !== PaymentStatus.PARTIALLY_REFUNDED) {
    throw new AppError(
      409,
      "PAYMENT_NOT_PAID",
      "Payment must be verified as PAID before creating an Easy Split allocation",
    );
  }

  if (
    order.splitSettlement &&
    (order.splitSettlement.settlementStatus === SplitOrderStatus.SPLIT_CREATED ||
      order.splitSettlement.settlementStatus === SplitOrderStatus.SETTLEMENT_INITIATED ||
      order.splitSettlement.settlementStatus === SplitOrderStatus.SETTLED)
  ) {
    return {
      order: serializeOrder(order),
      alreadySplit: true,
    };
  }

  const makerVendor = await prisma.makerPayoutAccount.findUnique({
    where: { userId: order.payeeId },
  });

  if (!makerVendor || makerVendor.status !== VendorStatus.ACTIVE) {
    throw new AppError(
      409,
      "MAKER_PAYOUT_ACCOUNT_REQUIRED",
      "Maker must connect an ACTIVE Cashfree Easy Split vendor account before splitting funds",
    );
  }

  const splitResponse = await gateway.splitOrderAfterPayment(
    order.orderId,
    {
      split: [
        {
          vendor_id: makerVendor.cashfreeVendorId,
          amount: paiseToCashfreeRupees(order.makerSharePaise),
          tags: {
            jobId: order.jobId,
            campusOsOrderId: order.orderId,
          },
        },
      ],
      disable_split: true,
    },
    `split_${order.orderId}`,
  );

  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobSplitSettlement.upsert({
      where: { paymentOrderId: order.id },
      create: {
        paymentOrderId: order.id,
        vendorId: makerVendor.cashfreeVendorId,
        splitAmountPaise: order.makerSharePaise,
        commissionAmountPaise: order.platformFeePaise,
        splitMode: "AFTER_PAYMENT",
        settlementStatus: SplitOrderStatus.SPLIT_CREATED,
        failureReason: null,
        rawLastPayload: toInputJson(splitResponse),
      },
      update: {
        vendorId: makerVendor.cashfreeVendorId,
        splitAmountPaise: order.makerSharePaise,
        commissionAmountPaise: order.platformFeePaise,
        settlementStatus: SplitOrderStatus.SPLIT_CREATED,
        failureReason: null,
        rawLastPayload: toInputJson(splitResponse),
      },
    });

    return tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: SplitOrderStatus.SPLIT_CREATED },
      include: ORDER_INCLUDE,
    });
  });

  return {
    order: serializeOrder(refreshed),
    alreadySplit: false,
  };
}

export async function syncOrderSplitStatus(params: { orderId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  const recon = await gateway.fetchSplitOrderRecon(order.orderId);
  const vendorItem = recon.vendors?.[0];
  const settlement = recon.settlement;

  const hasUtr = Boolean(settlement?.transfer_utr);
  const nextStatus: SplitOrderStatus = hasUtr
    ? SplitOrderStatus.SETTLED
    : vendorItem?.settlement_id
      ? SplitOrderStatus.SETTLEMENT_INITIATED
      : order.splitStatus;

  const existingVendor = await prisma.makerPayoutAccount.findUnique({
    where: { userId: order.payeeId },
    select: { cashfreeVendorId: true },
  });

  const vendorId =
    vendorItem?.vendor_id ?? order.splitSettlement?.vendorId ?? existingVendor?.cashfreeVendorId;

  if (!vendorId) {
    return {
      order: serializeOrder(order),
      recon,
    };
  }

  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobSplitSettlement.upsert({
      where: { paymentOrderId: order.id },
      create: {
        paymentOrderId: order.id,
        vendorId,
        splitAmountPaise: order.makerSharePaise,
        commissionAmountPaise: order.platformFeePaise,
        splitMode: order.splitSettlement?.splitMode ?? "AFTER_PAYMENT",
        settlementId: vendorItem?.settlement_id ? String(vendorItem.settlement_id) : null,
        utr: settlement?.transfer_utr ?? null,
        settlementStatus: nextStatus,
        settledAmountPaise: settlement?.settlement_amount
          ? cashfreeRupeesToPaise(settlement.settlement_amount)
          : null,
        serviceChargePaise: settlement?.service_charge
          ? cashfreeRupeesToPaise(settlement.service_charge)
          : null,
        serviceTaxPaise: settlement?.service_tax
          ? cashfreeRupeesToPaise(settlement.service_tax)
          : null,
        settlementEligibilityAt: vendorItem?.settlement_eligibility_date
          ? new Date(vendorItem.settlement_eligibility_date)
          : null,
        settledAt: settlement?.transfer_time ? new Date(settlement.transfer_time) : null,
        rawLastPayload: toInputJson(recon),
      },
      update: {
        ...(vendorItem?.settlement_id ? { settlementId: String(vendorItem.settlement_id) } : {}),
        ...(settlement?.transfer_utr ? { utr: settlement.transfer_utr } : {}),
        settlementStatus: nextStatus,
        ...(settlement?.settlement_amount !== undefined
          ? { settledAmountPaise: cashfreeRupeesToPaise(settlement.settlement_amount) }
          : {}),
        ...(settlement?.service_charge !== undefined
          ? { serviceChargePaise: cashfreeRupeesToPaise(settlement.service_charge) }
          : {}),
        ...(settlement?.service_tax !== undefined
          ? { serviceTaxPaise: cashfreeRupeesToPaise(settlement.service_tax) }
          : {}),
        ...(vendorItem?.settlement_eligibility_date
          ? { settlementEligibilityAt: new Date(vendorItem.settlement_eligibility_date) }
          : {}),
        ...(settlement?.transfer_time ? { settledAt: new Date(settlement.transfer_time) } : {}),
        rawLastPayload: toInputJson(recon),
      },
    });

    return tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: nextStatus },
      include: ORDER_INCLUDE,
    });
  });

  return {
    order: serializeOrder(refreshed),
    recon,
  };
}

export async function simulateSandboxVendorSettlement(params: {
  orderId: string;
  auth: AuthContext;
  status: SandboxSettlementSimStatus;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  if (order.status !== PaymentStatus.PAID && order.status !== PaymentStatus.PARTIALLY_REFUNDED) {
    throw new AppError(409, "PAYMENT_NOT_PAID", "Order must be PAID before simulating settlement");
  }

  if (!order.splitSettlement) {
    throw new AppError(
      409,
      "SPLIT_NOT_CREATED",
      "Create an Easy Split allocation on this order before simulating vendor settlement",
    );
  }

  const simResponse = await gateway.simulateVendorSettlement({
    merchantOrderIds: [order.orderId],
    status: params.status,
  });

  const mappedStatus =
    params.status === "SUCCESS"
      ? SplitOrderStatus.SETTLED
      : params.status === "FAILED"
        ? SplitOrderStatus.FAILED
        : SplitOrderStatus.SETTLEMENT_INITIATED;

  const now = new Date();
  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobSplitSettlement.update({
      where: { id: order.splitSettlement!.id },
      data: {
        settlementStatus: mappedStatus,
        ...(params.status === "INITIATED" ? { settlementInitiatedAt: now } : {}),
        ...(params.status === "SUCCESS"
          ? {
              settledAt: now,
              settledAmountPaise: order.makerSharePaise,
            }
          : {}),
        ...(params.status === "FAILED"
          ? { failureReason: "Simulated failure in Cashfree Sandbox" }
          : { failureReason: null }),
        rawLastPayload: toInputJson(simResponse),
      },
    });

    return tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: mappedStatus },
      include: ORDER_INCLUDE,
    });
  });

  await createAndDispatchNotification({
    userId: order.payeeId,
    type: NotificationType.SETTLEMENT_UPDATED,
    title: `Sandbox settlement: ${params.status}`,
    body: `Easy Split settlement simulation updated order ${order.orderId} to ${mappedStatus}.`,
    actionUrl: "/earnings",
    entityType: "JOB_SETTLEMENT",
    entityId: order.orderId,
  }).catch(() => undefined);

  return {
    order: serializeOrder(refreshed),
    simulation: simResponse,
  };
}

export async function createOrderRefund(params: {
  orderId: string;
  auth: AuthContext;
  input: CreateRefundInput;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  if (
    order.payerId !== params.auth.user.id &&
    params.auth.user.platformRole !== PlatformRole.PLATFORM_ADMIN
  ) {
    throw new AppError(403, "FORBIDDEN", "Only the payer or platform admin can initiate refunds");
  }

  if (order.status !== PaymentStatus.PAID && order.status !== PaymentStatus.PARTIALLY_REFUNDED) {
    throw new AppError(409, "ORDER_NOT_REFUNDABLE", "Only verified paid orders can be refunded");
  }

  const activeCommittedRefundPaise = order.refunds
    .filter((r) => r.status === RefundStatus.SUCCESS || r.status === RefundStatus.PENDING)
    .reduce((sum, item) => sum + item.amountPaise, 0);

  const remainingPaise = order.grossAmountPaise - activeCommittedRefundPaise;
  if (remainingPaise <= 0) {
    throw new AppError(
      409,
      "NO_REFUNDABLE_BALANCE",
      "This payment order has already been fully refunded",
    );
  }

  const refundAmountPaise = params.input.amountPaise ?? remainingPaise;
  if (refundAmountPaise > remainingPaise) {
    throw new AppError(
      400,
      "REFUND_EXCEEDS_BALANCE",
      `Refund amount exceeds remaining refundable balance (${remainingPaise} paise)`,
    );
  }

  const refundId = `cosref_${crypto.randomBytes(6).toString("hex")}`;
  const refundNote = params.input.sandboxSimulationStatus ?? params.input.reason;

  const cfRefund = await gateway.createRefund(
    order.orderId,
    {
      refund_id: refundId,
      refund_amount: paiseToCashfreeRupees(refundAmountPaise),
      refund_note: refundNote,
    },
    refundId,
  );

  const refundStatus = mapRefundStatus(cfRefund.refund_status);

  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobRefund.create({
      data: {
        paymentOrderId: order.id,
        refundId,
        cfRefundId: cfRefund.cf_refund_id ? String(cfRefund.cf_refund_id) : null,
        amountPaise: refundAmountPaise,
        reason: params.input.reason,
        sandboxSimulationStatus: params.input.sandboxSimulationStatus ?? null,
        status: refundStatus,
        refundArn: cfRefund.refund_arn ?? null,
        initiatedById: params.auth.user.id,
        processedAt: refundStatus === RefundStatus.SUCCESS ? new Date() : null,
        rawLastPayload: toInputJson(cfRefund),
      },
    });

    const successfulRefundedPaise = await tx.jobRefund.aggregate({
      where: { paymentOrderId: order.id, status: RefundStatus.SUCCESS },
      _sum: { amountPaise: true },
    });
    const totalRefunded = successfulRefundedPaise._sum.amountPaise ?? 0;

    const nextOrderStatus =
      totalRefunded >= order.grossAmountPaise
        ? PaymentStatus.REFUNDED
        : totalRefunded > 0
          ? PaymentStatus.PARTIALLY_REFUNDED
          : order.status;

    return tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: {
        refundedAmountPaise: totalRefunded,
        status: nextOrderStatus,
      },
      include: ORDER_INCLUDE,
    });
  });

  await createAndDispatchNotification({
    userId: order.payeeId,
    type: NotificationType.REFUND_UPDATED,
    title: "Sandbox refund initiated",
    body: `Refund ${refundId} (${refundStatus}) initiated on order ${order.orderId}.`,
    actionUrl: "/earnings",
    entityType: "JOB_REFUND",
    entityId: refundId,
  }).catch(() => undefined);

  return {
    order: serializeOrder(refreshed),
    refund: serializeRefund(refreshed.refunds[0]!),
  };
}

export async function syncOrderRefundStatus(params: {
  orderId: string;
  refundId: string;
  auth: AuthContext;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  const existingRefund = order.refunds.find((r) => r.refundId === params.refundId);
  if (!existingRefund) {
    throw new AppError(404, "REFUND_NOT_FOUND", "Refund record not found");
  }

  const cfRefund = await gateway.fetchRefund(order.orderId, existingRefund.refundId);
  const nextRefundStatus = mapRefundStatus(cfRefund.refund_status);

  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobRefund.update({
      where: { id: existingRefund.id },
      data: {
        status: nextRefundStatus,
        ...(cfRefund.cf_refund_id ? { cfRefundId: String(cfRefund.cf_refund_id) } : {}),
        ...(cfRefund.refund_arn ? { refundArn: cfRefund.refund_arn } : {}),
        ...(nextRefundStatus === RefundStatus.SUCCESS && !existingRefund.processedAt
          ? { processedAt: new Date() }
          : {}),
        rawLastPayload: toInputJson(cfRefund),
      },
    });

    const successfulRefundedPaise = await tx.jobRefund.aggregate({
      where: { paymentOrderId: order.id, status: RefundStatus.SUCCESS },
      _sum: { amountPaise: true },
    });
    const totalRefunded = successfulRefundedPaise._sum.amountPaise ?? 0;

    const nextOrderStatus =
      totalRefunded >= order.grossAmountPaise
        ? PaymentStatus.REFUNDED
        : totalRefunded > 0
          ? PaymentStatus.PARTIALLY_REFUNDED
          : order.status;

    return tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: {
        refundedAmountPaise: totalRefunded,
        status: nextOrderStatus,
      },
      include: ORDER_INCLUDE,
    });
  });

  return {
    order: serializeOrder(refreshed),
  };
}

export async function getMyEarningsSummary(userId: string) {
  const prisma = getPrismaClient();

  const [payoutAccount, orders] = await Promise.all([
    prisma.makerPayoutAccount.findUnique({ where: { userId } }),
    prisma.jobPaymentOrder.findMany({
      where: { payeeId: userId },
      orderBy: [{ createdAt: "desc" }],
      include: EARNINGS_ORDER_INCLUDE,
    }),
  ]);

  let grossEarnedPaise = 0;
  let platformFeesPaise = 0;
  let netMakerSharePaise = 0;
  let settledPaise = 0;
  let pendingSettlementPaise = 0;
  let refundedPaise = 0;
  let paidOrdersCount = 0;

  for (const order of orders) {
    const isPaidLifecycle =
      order.status === PaymentStatus.PAID ||
      order.status === PaymentStatus.PARTIALLY_REFUNDED ||
      order.status === PaymentStatus.REFUNDED;

    if (!isPaidLifecycle) {
      continue;
    }

    paidOrdersCount += 1;
    grossEarnedPaise += order.grossAmountPaise;
    platformFeesPaise += order.platformFeePaise;
    netMakerSharePaise += order.makerSharePaise;
    refundedPaise += order.refundedAmountPaise;

    if (order.splitStatus === SplitOrderStatus.SETTLED) {
      settledPaise += order.splitSettlement?.settledAmountPaise ?? order.makerSharePaise;
    } else if (order.status !== PaymentStatus.REFUNDED) {
      pendingSettlementPaise += order.makerSharePaise;
    }
  }

  return {
    sandbox: getCashfreeSandboxStatus(),
    payoutAccount: payoutAccount ? serializePayoutAccount(payoutAccount) : null,
    summary: {
      paidOrdersCount,
      grossEarnedPaise,
      platformFeesPaise,
      netMakerSharePaise,
      settledPaise,
      pendingSettlementPaise,
      refundedPaise,
    },
    orders: orders.map((row) => ({
      ...serializeOrder(row),
      job: {
        id: row.job.id,
        title: row.job.assignmentRequest.title,
        jobStatus: row.job.jobStatus,
        agreedPricePaise: row.job.agreedPricePaise,
        agreedDeadline: row.job.agreedDeadline,
      },
      payer: {
        id: row.job.requester.id,
        fullName: row.job.requester.profile?.fullName ?? "CampusOS Student",
        username: row.job.requester.profile?.username ?? "student",
        profileImageUrl: row.job.requester.profile?.profileImageUrl ?? null,
      },
    })),
  };
}

export async function processCashfreeWebhook(params: {
  signature: string;
  timestamp: string;
  rawBody: string;
}): Promise<{ received: true; duplicate?: boolean; eventType: string }> {
  const gateway = getCashfreeGateway();
  if (!gateway.verifyWebhookSignature(params)) {
    throw new AppError(
      401,
      "INVALID_WEBHOOK_SIGNATURE",
      "Cashfree webhook signature verification failed",
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    throw new AppError(400, "INVALID_WEBHOOK_PAYLOAD", "Malformed JSON webhook payload");
  }

  const eventType =
    typeof parsed.type === "string" && parsed.type.trim() ? parsed.type.trim() : "UNKNOWN";
  const data = (
    typeof parsed.data === "object" && parsed.data !== null ? parsed.data : {}
  ) as Record<string, unknown>;

  const orderObj = (data.order ?? {}) as Record<string, unknown>;
  const paymentObj = (data.payment ?? {}) as Record<string, unknown>;
  const refundObj = (data.refund ?? {}) as Record<string, unknown>;
  const settlementObj = (data.settlement ?? {}) as Record<string, unknown>;

  const orderId =
    (typeof orderObj.order_id === "string" ? orderObj.order_id : null) ??
    (typeof refundObj.order_id === "string" ? refundObj.order_id : null) ??
    (typeof settlementObj.order_id === "string" ? settlementObj.order_id : null);
  const vendorId = typeof settlementObj.vendor_id === "string" ? settlementObj.vendor_id : null;

  const eventHash = crypto
    .createHash("sha256")
    .update(`${params.timestamp}:${params.rawBody}`)
    .digest("hex");
  const eventKey = `cfwh_${eventType}_${eventHash.slice(0, 32)}`;

  const prisma = getPrismaClient();

  try {
    await prisma.cashfreeWebhookEvent.create({
      data: {
        eventKey,
        eventType,
        orderId,
        vendorId,
        signatureVerified: true,
        payload: toInputJson(parsed),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { received: true, duplicate: true, eventType };
    }
    throw error;
  }

  try {
    if (eventType === "PAYMENT_SUCCESS_WEBHOOK" && orderId) {
      const paymentAmountPaise = cashfreeRupeesToPaise(
        (paymentObj.payment_amount ?? orderObj.order_amount) as number | string | undefined,
      );
      const { order, newlyPaid } = await applyVerifiedPaymentTransition({
        orderId,
        cfPaymentId: asOptionalIdString(paymentObj.cf_payment_id),
        cfOrderId: asOptionalIdString(orderObj.cf_order_id),
        paidAmountPaise: paymentAmountPaise,
        paidAt:
          typeof paymentObj.payment_time === "string"
            ? new Date(paymentObj.payment_time)
            : new Date(),
        rawPayload: parsed,
      });
      if (newlyPaid) {
        await notifyPaymentConfirmed(order);
      }
    } else if (
      (eventType === "PAYMENT_FAILED_WEBHOOK" || eventType === "PAYMENT_USER_DROPPED_WEBHOOK") &&
      orderId
    ) {
      await prisma.jobPaymentOrder.updateMany({
        where: {
          orderId,
          status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
        },
        data: {
          status:
            eventType === "PAYMENT_USER_DROPPED_WEBHOOK"
              ? PaymentStatus.CANCELLED
              : PaymentStatus.FAILED,
          failureReason:
            typeof paymentObj.payment_message === "string" ? paymentObj.payment_message : eventType,
          rawLastResponse: toInputJson(parsed),
        },
      });
    } else if (eventType === "REFUND_STATUS_WEBHOOK" && typeof refundObj.refund_id === "string") {
      const nextRefundStatus = mapRefundStatus(refundObj.refund_status);
      const refundRow = await prisma.jobRefund.findUnique({
        where: { refundId: refundObj.refund_id },
      });

      if (refundRow) {
        await prisma.$transaction(async (tx) => {
          await tx.jobRefund.update({
            where: { id: refundRow.id },
            data: {
              status: nextRefundStatus,
              ...(asOptionalIdString(refundObj.cf_refund_id)
                ? { cfRefundId: asOptionalIdString(refundObj.cf_refund_id)! }
                : {}),
              ...(typeof refundObj.refund_arn === "string"
                ? { refundArn: refundObj.refund_arn }
                : {}),
              ...(nextRefundStatus === RefundStatus.SUCCESS && !refundRow.processedAt
                ? { processedAt: new Date() }
                : {}),
              rawLastPayload: toInputJson(parsed),
            },
          });

          const parentOrder = await tx.jobPaymentOrder.findUniqueOrThrow({
            where: { id: refundRow.paymentOrderId },
          });

          const agg = await tx.jobRefund.aggregate({
            where: { paymentOrderId: parentOrder.id, status: RefundStatus.SUCCESS },
            _sum: { amountPaise: true },
          });
          const totalRefunded = agg._sum.amountPaise ?? 0;

          await tx.jobPaymentOrder.update({
            where: { id: parentOrder.id },
            data: {
              refundedAmountPaise: totalRefunded,
              status:
                totalRefunded >= parentOrder.grossAmountPaise
                  ? PaymentStatus.REFUNDED
                  : totalRefunded > 0
                    ? PaymentStatus.PARTIALLY_REFUNDED
                    : parentOrder.status,
            },
          });
        });
      }
    } else if (
      eventType === "VENDOR_SETTLEMENT_INITIATED" ||
      eventType === "VENDOR_SETTLEMENT_CREATED" ||
      eventType === "VENDOR_SETTLEMENT_SUCCESS" ||
      eventType === "VENDOR_SETTLEMENT_FAILED" ||
      eventType === "VENDOR_SETTLEMENT_REVERSED"
    ) {
      const mappedSplitStatus =
        eventType === "VENDOR_SETTLEMENT_SUCCESS"
          ? SplitOrderStatus.SETTLED
          : eventType === "VENDOR_SETTLEMENT_FAILED"
            ? SplitOrderStatus.FAILED
            : eventType === "VENDOR_SETTLEMENT_REVERSED"
              ? SplitOrderStatus.REVERSED
              : SplitOrderStatus.SETTLEMENT_INITIATED;

      const splitFilter: Prisma.JobSplitSettlementWhereInput | null = orderId
        ? { paymentOrder: { orderId } }
        : vendorId
          ? {
              vendorId,
              settlementStatus: {
                in: [SplitOrderStatus.SPLIT_CREATED, SplitOrderStatus.SETTLEMENT_INITIATED],
              },
            }
          : null;

      if (splitFilter) {
        const targets = await prisma.jobSplitSettlement.findMany({
          where: splitFilter,
          include: { paymentOrder: true },
          take: 25,
        });

        for (const target of targets) {
          await prisma.$transaction(async (tx) => {
            await tx.jobSplitSettlement.update({
              where: { id: target.id },
              data: {
                settlementStatus: mappedSplitStatus,
                ...(asOptionalIdString(settlementObj.settlement_id)
                  ? { settlementId: asOptionalIdString(settlementObj.settlement_id)! }
                  : {}),
                ...(typeof settlementObj.utr === "string" ? { utr: settlementObj.utr } : {}),
                ...(settlementObj.amount_settled !== undefined
                  ? {
                      settledAmountPaise: cashfreeRupeesToPaise(
                        settlementObj.amount_settled as number | string,
                      ),
                    }
                  : {}),
                ...(settlementObj.service_charge !== undefined
                  ? {
                      serviceChargePaise: cashfreeRupeesToPaise(
                        settlementObj.service_charge as number | string,
                      ),
                    }
                  : {}),
                ...(settlementObj.service_tax !== undefined
                  ? {
                      serviceTaxPaise: cashfreeRupeesToPaise(
                        settlementObj.service_tax as number | string,
                      ),
                    }
                  : {}),
                ...(typeof settlementObj.settlement_initiated_on === "string"
                  ? { settlementInitiatedAt: new Date(settlementObj.settlement_initiated_on) }
                  : {}),
                ...(typeof settlementObj.settled_on === "string"
                  ? { settledAt: new Date(settlementObj.settled_on) }
                  : mappedSplitStatus === SplitOrderStatus.SETTLED
                    ? { settledAt: new Date() }
                    : {}),
                ...(typeof settlementObj.reason === "string"
                  ? { failureReason: settlementObj.reason }
                  : {}),
                rawLastPayload: toInputJson(parsed),
              },
            });

            await tx.jobPaymentOrder.update({
              where: { id: target.paymentOrderId },
              data: { splitStatus: mappedSplitStatus },
            });
          });

          await createAndDispatchNotification({
            userId: target.paymentOrder.payeeId,
            type: NotificationType.SETTLEMENT_UPDATED,
            title: `Vendor settlement ${mappedSplitStatus.toLowerCase()}`,
            body: `Easy Split settlement update (${eventType}) on order ${target.paymentOrder.orderId}.`,
            actionUrl: "/earnings",
            entityType: "JOB_SETTLEMENT",
            entityId: target.paymentOrder.orderId,
          }).catch(() => undefined);
        }
      }
    }

    await prisma.cashfreeWebhookEvent.update({
      where: { eventKey },
      data: { processedAt: new Date() },
    });
  } catch (error) {
    logger.warn("Cashfree webhook processing error", {
      eventType,
      orderId,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    await prisma.cashfreeWebhookEvent
      .update({
        where: { eventKey },
        data: {
          processingError: error instanceof Error ? error.message : "Webhook processing error",
        },
      })
      .catch(() => undefined);
    throw error;
  }

  return { received: true, eventType };
}
