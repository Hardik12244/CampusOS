import crypto from "node:crypto";
import {
  AssignmentRequestStatus,
  DisputeStatus,
  JobPaymentState,
  JobStatus,
  NotificationType,
  PaymentEventSource,
  PaymentMode,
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
  type PaymentEvent,
} from "@campus-os/database";
import { env } from "../../config/env.js";
import { hasCollegeAccess, type AuthContext } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";
import { logger } from "../../utils/logger.js";
import { createAndDispatchNotification } from "../notifications/notifications.service.js";
import { getCashfreeGateway, type SandboxSettlementSimStatus } from "./cashfree.client.js";
import {
  getConfiguredPaymentModeDb,
  getConfiguredProviderName,
  recordPaymentEvent,
  syncJobPaymentState,
} from "./paymentState.js";
import {
  calculateSplitAmounts,
  cashfreeRupeesToPaise,
  paiseToCashfreeRupees,
} from "./payments.math.js";
import type {
  CreateJobOrderInput,
  CreateRefundInput,
  MockOrderSimulationInput,
  MockVendorSimulationInput,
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
    paymentMode: row.paymentMode,
    provider: row.provider,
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
    failureReason: row.failureReason,
    verificationNotes: row.verificationNotes,
    lastSyncedAt: row.lastSyncedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializePaymentEvent(row: PaymentEvent) {
  return {
    id: row.id,
    jobId: row.jobId,
    paymentOrderId: row.paymentOrderId,
    disputeId: row.disputeId,
    paymentMode: row.paymentMode,
    provider: row.provider,
    eventType: row.eventType,
    source: row.source,
    previousState: row.previousState,
    nextState: row.nextState,
    amountPaise: row.amountPaise,
    actorId: row.actorId,
    message: row.message,
    metadata: row.metadata,
    createdAt: row.createdAt,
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
    paymentMode: row.paymentMode,
    provider: row.provider,
    orderId: row.orderId,
    cfOrderId: row.cfOrderId,
    cfPaymentId: row.cfPaymentId,
    paymentSessionId: row.paymentSessionId,
    payerId: row.payerId,
    payeeId: row.payeeId,
    currency: row.currency,
    acceptedBidSnapshotPaise: row.acceptedBidSnapshotPaise ?? row.grossAmountPaise,
    grossAmountPaise: row.grossAmountPaise,
    platformFeeBps: row.platformFeeBps,
    platformFeePaise: row.platformFeePaise,
    makerSharePaise: row.makerSharePaise,
    refundedAmountPaise: row.refundedAmountPaise,
    status: row.status,
    splitStatus: row.splitStatus,
    isSandbox: row.isSandbox,
    isSimulated: row.paymentMode === PaymentMode.MOCK,
    paidAt: row.paidAt,
    webhookReceivedAt: row.webhookReceivedAt,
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
  const activeMode = getConfiguredPaymentModeDb();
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
      paymentState: true,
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
          payoutAccounts: {
            where: { paymentMode: activeMode },
            take: 1,
          },
        },
      },
      disputes: {
        where: { status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] } },
        orderBy: [{ createdAt: "desc" }],
        select: { id: true, status: true, reason: true, createdAt: true },
        take: 1,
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
  const activeMode = getConfiguredPaymentModeDb();
  const isMock = activeMode === PaymentMode.MOCK;

  return {
    environment: isMock ? "mock" : env.cashfree.environment,
    paymentMode: activeMode,
    provider: getConfiguredProviderName(activeMode),
    isDemoMode: isMock,
    sandboxOnly: true,
    liveEnabled: false,
    baseUrl: isMock ? "mock://local-simulator" : env.cashfree.baseUrl,
    apiVersion: env.cashfree.apiVersion,
    platformFeeBps: env.cashfree.platformFeeBps,
    configured: gateway.isConfigured(),
    limitations: isMock
      ? [
          "DEMO / SIMULATED PAYMENT MODE — Zero calls are made to Cashfree or any live bank.",
          "Transactions created in DEMO mode are isolated from Cashfree Sandbox records and cannot be used in production.",
        ]
      : [
          "Sandbox mode only — no real money movement or live bank settlements.",
          "Hold-until-client-approval relies on Split After Payment (~2-day default window) or deferred settlements (45-day max cap) and requires live marketplace underwriting and vendor KYC approval in production.",
        ],
  };
}

export async function enableSandboxEasySplitForTesting() {
  const gateway = getCashfreeGateway();
  const res = await gateway.enableSandboxEasySplit();
  return { sandboxResponse: res, paymentMode: getConfiguredPaymentModeDb() };
}

export async function fetchSandboxEasySplitStatus() {
  const gateway = getCashfreeGateway();
  const res = await gateway.getSandboxEasySplitStatus();
  return { sandboxResponse: res, paymentMode: getConfiguredPaymentModeDb() };
}

export async function getMyPayoutAccount(userId: string) {
  const prisma = getPrismaClient();
  const activeMode = getConfiguredPaymentModeDb();
  const account = await prisma.makerPayoutAccount.findUnique({
    where: { userId_paymentMode: { userId, paymentMode: activeMode } },
  });
  return {
    payoutAccount: account ? serializePayoutAccount(account) : null,
    paymentMode: activeMode,
  };
}

export async function upsertMyPayoutAccount(params: {
  auth: AuthContext;
  input: UpsertVendorAccountInput;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const activeMode = getConfiguredPaymentModeDb();
  const activeProvider = getConfiguredProviderName(activeMode);
  const userId = params.auth.user.id;
  const existing = await prisma.makerPayoutAccount.findUnique({
    where: { userId_paymentMode: { userId, paymentMode: activeMode } },
  });

  const vendorPrefix = activeMode === PaymentMode.MOCK ? "mockv_" : "cosv_";
  const vendorId =
    existing?.cashfreeVendorId ??
    `${vendorPrefix}${userId.replace(/[^a-zA-Z0-9_]/g, "")}`.slice(0, 48);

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

  const mockRequestedStatus =
    activeMode === PaymentMode.MOCK && params.input.mockVendorOutcome
      ? params.input.mockVendorOutcome === "REJECTED"
        ? "BLOCKED"
        : params.input.mockVendorOutcome
      : "ACTIVE";

  const createPayload = {
    vendor_id: vendorId,
    status: mockRequestedStatus,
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
    status: mockRequestedStatus,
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
      if (error instanceof AppError && error.message.toLowerCase().includes("already")) {
        cashfreeRes = await gateway.updateVendor(vendorId, updatePayload);
      } else {
        throw error;
      }
    }
  }

  let vendorStatus = mapVendorStatus(cashfreeRes.status ?? mockRequestedStatus);
  if (activeMode === PaymentMode.CASHFREE_SANDBOX) {
    try {
      const fetched = await gateway.fetchVendor(vendorId);
      vendorStatus = mapVendorStatus(fetched.status ?? cashfreeRes.status ?? "ACTIVE");
      cashfreeRes = { ...cashfreeRes, fetched };
    } catch {
      // Keep create/update response status when immediate fetch is pending
    }
  }

  const failureReason =
    vendorStatus === VendorStatus.BLOCKED
      ? activeMode === PaymentMode.MOCK
        ? "DEMO SIMULATION: Vendor KYC/payout onboarding rejected."
        : "Vendor marked BLOCKED by Cashfree Easy Split."
      : vendorStatus === VendorStatus.ACTION_REQUIRED
        ? "Additional KYC or payout verification required."
        : null;

  const saved = await prisma.makerPayoutAccount.upsert({
    where: { userId_paymentMode: { userId, paymentMode: activeMode } },
    create: {
      userId,
      paymentMode: activeMode,
      provider: activeProvider,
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
      isSandboxVendor: activeMode === PaymentMode.CASHFREE_SANDBOX,
      failureReason,
      verificationNotes:
        activeMode === PaymentMode.MOCK
          ? "Simulated local vendor account (Demo Mode)"
          : "Sandbox Easy Split vendor",
      lastSyncedAt: new Date(),
      rawResponse: toInputJson(cashfreeRes),
    },
    update: {
      provider: activeProvider,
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
      failureReason,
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
  const activeMode = getConfiguredPaymentModeDb();
  const existing = await prisma.makerPayoutAccount.findUnique({
    where: { userId_paymentMode: { userId, paymentMode: activeMode } },
  });

  if (!existing) {
    throw new AppError(404, "VENDOR_NOT_FOUND", "No payout account is linked yet for this mode");
  }

  if (existing.paymentMode === PaymentMode.MOCK) {
    return { payoutAccount: serializePayoutAccount(existing) };
  }

  const fetched = await gateway.fetchVendor(existing.cashfreeVendorId);
  const nextStatus = mapVendorStatus(fetched.status);
  const updated = await prisma.makerPayoutAccount.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      failureReason:
        nextStatus === VendorStatus.BLOCKED ? "Vendor blocked by Cashfree Easy Split" : null,
      lastSyncedAt: new Date(),
      rawResponse: toInputJson(fetched),
    },
  });

  return { payoutAccount: serializePayoutAccount(updated) };
}

export async function simulateMockVendorStatus(params: {
  userId: string;
  input: MockVendorSimulationInput;
}) {
  if (env.nodeEnv === "production" || env.paymentMode !== "mock") {
    throw new AppError(
      403,
      "MOCK_SIMULATION_FORBIDDEN",
      "Demo vendor status simulation is only allowed in local/test mock mode",
    );
  }
  const prisma = getPrismaClient();
  const existing = await prisma.makerPayoutAccount.findUnique({
    where: { userId_paymentMode: { userId: params.userId, paymentMode: PaymentMode.MOCK } },
  });
  if (!existing) {
    throw new AppError(404, "VENDOR_NOT_FOUND", "Save a mock payout account first");
  }

  const mappedStatus = params.input.status;
  const updated = await prisma.makerPayoutAccount.update({
    where: { id: existing.id },
    data: {
      status: mappedStatus,
      failureReason:
        mappedStatus === VendorStatus.BLOCKED || mappedStatus === VendorStatus.ACTION_REQUIRED
          ? (params.input.failureReason ?? `DEMO SIMULATION: Vendor marked ${mappedStatus}`)
          : null,
      lastSyncedAt: new Date(),
    },
  });

  return { payoutAccount: serializePayoutAccount(updated) };
}

export async function getJobPaymentOverview(params: { jobId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const activeMode = getConfiguredPaymentModeDb();
  const job = await assertAuthorizedJobParticipant(params.jobId, params.auth, { allowAdmin: true });
  const breakdown = calculateSplitAmounts(job.agreedPricePaise, env.cashfree.platformFeeBps);

  const [orders, events, disputes] = await Promise.all([
    prisma.jobPaymentOrder.findMany({
      where: { jobId: job.id, paymentMode: activeMode },
      orderBy: [{ createdAt: "desc" }],
      include: ORDER_INCLUDE,
    }),
    prisma.paymentEvent.findMany({
      where: { jobId: job.id, paymentMode: activeMode },
      orderBy: [{ createdAt: "desc" }],
      take: 40,
    }),
    prisma.dispute.findMany({
      where: { jobId: job.id },
      orderBy: [{ createdAt: "desc" }],
      select: {
        id: true,
        status: true,
        decision: true,
        reason: true,
        evidenceNotes: true,
        resolutionNote: true,
        raisedById: true,
        againstUserId: true,
        resolvedAt: true,
        createdAt: true,
      },
    }),
  ]);

  const activeOrder =
    orders.find(
      (o) =>
        o.status === PaymentStatus.PAID ||
        o.status === PaymentStatus.PARTIALLY_REFUNDED ||
        o.status === PaymentStatus.REFUNDED,
    ) ??
    orders[0] ??
    null;

  const makerPayout = job.provider.payoutAccounts[0] ?? null;

  return {
    sandbox: getCashfreeSandboxStatus(),
    job: {
      id: job.id,
      title: job.assignmentRequest.title,
      jobStatus: job.jobStatus,
      paymentState: job.paymentState,
      agreedPricePaise: job.agreedPricePaise,
      agreedDeadline: job.agreedDeadline,
      requesterId: job.requesterId,
      providerId: job.providerId,
      viewerRole:
        job.requesterId === params.auth.user.id
          ? "REQUESTER"
          : job.providerId === params.auth.user.id
            ? "PROVIDER"
            : "ADMIN",
    },
    breakdown,
    makerPayoutReady: Boolean(makerPayout && makerPayout.status === VendorStatus.ACTIVE),
    makerVendorStatus: makerPayout?.status ?? null,
    activeOrder: activeOrder ? serializeOrder(activeOrder) : null,
    orders: orders.map(serializeOrder),
    paymentEvents: events.map(serializePaymentEvent),
    disputes,
  };
}

export async function createJobPaymentOrder(params: {
  jobId: string;
  auth: AuthContext;
  input: CreateJobOrderInput;
}) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const activeMode = getConfiguredPaymentModeDb();
  const activeProvider = getConfiguredProviderName(activeMode);
  const job = await assertAuthorizedJobParticipant(params.jobId, params.auth);

  if (job.requesterId !== params.auth.user.id) {
    throw new AppError(403, "FORBIDDEN", "Only the requester can pay for this job");
  }

  if (job.jobStatus === JobStatus.CANCELLED) {
    throw new AppError(409, "JOB_CANCELLED", "Cannot create a payment order for a cancelled job");
  }

  if (job.disputes.length > 0) {
    throw new AppError(
      409,
      "JOB_DISPUTED",
      "Cannot create a new payment order while a dispute is active on this job",
    );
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
      paymentMode: activeMode,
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
  const orderPrefix = activeMode === PaymentMode.MOCK ? "mockpay_" : "cospay_";
  const orderId =
    `${orderPrefix}${job.id.slice(-10)}_${crypto.randomBytes(4).toString("hex")}`.replace(
      /[^a-zA-Z0-9_-]/g,
      "",
    );
  const returnUrl = `${env.appUrl}/jobs/${encodeURIComponent(job.id)}/pay?order_id={order_id}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const makerPayout = job.provider.payoutAccounts[0] ?? null;
  const canAttachStaticSplit =
    Boolean(params.input.splitAtOrderCreation) && makerPayout?.status === VendorStatus.ACTIVE;
  const vendorId = canAttachStaticSplit ? makerPayout.cashfreeVendorId : null;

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
        ...(activeMode === PaymentMode.CASHFREE_SANDBOX && env.apiPublicUrl.startsWith("https://")
          ? { notify_url: `${env.apiPublicUrl}/api/webhooks/cashfree` }
          : {}),
      },
      order_expiry_time: expiresAt.toISOString(),
      order_note: `CampusOS ${activeMode === PaymentMode.MOCK ? "DEMO" : "sandbox"} job payment (${job.id})`,
      order_tags: {
        jobId: job.id,
        collegeId: job.collegeId,
        mode: activeMode === PaymentMode.MOCK ? "mock" : "sandbox",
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
        paymentMode: activeMode,
        provider: activeProvider,
        orderId,
        cfOrderId: cfOrder.cf_order_id ? String(cfOrder.cf_order_id) : null,
        paymentSessionId: cfOrder.payment_session_id ?? null,
        payerId: job.requesterId,
        payeeId: job.providerId,
        currency: "INR",
        acceptedBidSnapshotPaise: job.agreedPricePaise,
        grossAmountPaise: breakdown.grossAmountPaise,
        platformFeeBps: breakdown.platformFeeBps,
        platformFeePaise: breakdown.platformFeePaise,
        makerSharePaise: breakdown.makerSharePaise,
        status: PaymentStatus.CREATED,
        splitStatus: canAttachStaticSplit
          ? SplitOrderStatus.SPLIT_CREATED
          : SplitOrderStatus.NOT_REQUESTED,
        isSandbox: activeMode === PaymentMode.CASHFREE_SANDBOX,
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

    const { previousState, nextState } = await syncJobPaymentState(tx, job.id);
    await recordPaymentEvent(tx, {
      jobId: job.id,
      paymentOrderId: orderRow.id,
      paymentMode: activeMode,
      provider: activeProvider,
      eventType: "ORDER_CREATED",
      source:
        activeMode === PaymentMode.MOCK
          ? PaymentEventSource.MOCK_SIMULATION
          : PaymentEventSource.USER,
      previousState,
      nextState,
      amountPaise: breakdown.grossAmountPaise,
      actorId: params.auth.user.id,
      message: `${activeMode === PaymentMode.MOCK ? "DEMO SIMULATED: " : ""}Payment order ${orderId} created for ₹${paiseToCashfreeRupees(breakdown.grossAmountPaise)}`,
      metadata: {
        acceptedBidSnapshotPaise: job.agreedPricePaise,
        platformFeePaise: breakdown.platformFeePaise,
        makerSharePaise: breakdown.makerSharePaise,
        splitAtOrderCreation: canAttachStaticSplit,
      },
    });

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
  source: PaymentEventSource;
  actorId?: string | null;
  fromWebhook?: boolean;
}): Promise<{ order: FullOrderRow; newlyPaid: boolean; lateAfterCancel: boolean }> {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        jobId: string;
        paymentMode: PaymentMode;
        provider: string;
        status: PaymentStatus;
        grossAmountPaise: number;
        payeeId: string;
        splitStatus: SplitOrderStatus;
      }>
    >`
      SELECT "id", "jobId", "paymentMode", "provider", "status", "grossAmountPaise", "payeeId", "splitStatus"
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
        "Verified payment amount does not match the job order amount",
      );
    }

    const parentJob = await tx.jobAgreement.findUniqueOrThrow({
      where: { id: row.jobId },
      select: { id: true, jobStatus: true, paymentState: true },
    });

    const alreadyPaid =
      row.status === PaymentStatus.PAID ||
      row.status === PaymentStatus.PARTIALLY_REFUNDED ||
      row.status === PaymentStatus.REFUNDED;

    const lateAfterCancel = !alreadyPaid && parentJob.jobStatus === JobStatus.CANCELLED;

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
          ...(params.fromWebhook ? { webhookReceivedAt: new Date() } : {}),
          failureReason: lateAfterCancel
            ? "Late payment received after job cancellation — refund required"
            : null,
          rawLastResponse: toInputJson(params.rawPayload),
        },
      });

      let nextState: JobPaymentState;
      if (lateAfterCancel) {
        await tx.jobAgreement.update({
          where: { id: parentJob.id },
          data: { paymentState: JobPaymentState.REFUND_PENDING },
        });
        nextState = JobPaymentState.REFUND_PENDING;
      } else {
        const synced = await syncJobPaymentState(tx, parentJob.id);
        nextState = synced.nextState;
      }

      await recordPaymentEvent(tx, {
        jobId: parentJob.id,
        paymentOrderId: row.id,
        paymentMode: row.paymentMode,
        provider: row.provider,
        eventType: lateAfterCancel ? "LATE_PAYMENT_ON_CANCELLED_JOB" : "PAYMENT_VERIFIED",
        source: params.source,
        previousState: parentJob.paymentState,
        nextState,
        amountPaise: row.grossAmountPaise,
        actorId: params.actorId ?? null,
        message: lateAfterCancel
          ? `Payment verified for order ${params.orderId} after job cancellation; flagged for refund.`
          : `Payment verified as PAID for order ${params.orderId}`,
        metadata: { cfPaymentId: params.cfPaymentId ?? null, lateAfterCancel },
      });
    } else if (params.fromWebhook) {
      await tx.jobPaymentOrder.update({
        where: { id: row.id },
        data: { webhookReceivedAt: new Date() },
      });
    }

    const refreshed = await tx.jobPaymentOrder.findUniqueOrThrow({
      where: { id: row.id },
      include: ORDER_INCLUDE,
    });

    return { order: refreshed, newlyPaid: !alreadyPaid, lateAfterCancel };
  });
}

async function notifyPaymentConfirmed(
  order: FullOrderRow,
  options: { lateAfterCancel?: boolean } = {},
): Promise<void> {
  const prisma = getPrismaClient();
  const job = await prisma.jobAgreement.findUnique({
    where: { id: order.jobId },
    select: { assignmentRequest: { select: { title: true } } },
  });
  const title = job?.assignmentRequest.title ?? "Assignment job";
  const inr = (order.grossAmountPaise / 100).toLocaleString("en-IN");
  const modeLabel = order.paymentMode === PaymentMode.MOCK ? "DEMO Simulated" : "Cashfree Sandbox";

  if (options.lateAfterCancel) {
    await Promise.allSettled([
      createAndDispatchNotification({
        userId: order.payerId,
        type: NotificationType.PAYMENT_CONFIRMED,
        title: "Late payment received on cancelled job",
        body: `₹${inr} (${modeLabel}) arrived after "${title}" was cancelled. Please initiate a refund.`,
        actionUrl: `/jobs/${order.jobId}/pay`,
        entityType: "JOB_PAYMENT_LATE",
        entityId: order.orderId,
      }),
      createAndDispatchNotification({
        userId: order.payeeId,
        type: NotificationType.PAYMENT_CONFIRMED,
        title: "Late client payment recorded on cancelled job",
        body: `₹${inr} (${modeLabel}) arrived after cancellation for "${title}". Payout will not be released.`,
        actionUrl: `/earnings`,
        entityType: "JOB_PAYMENT_LATE",
        entityId: order.orderId,
      }),
    ]);
    return;
  }

  await Promise.allSettled([
    createAndDispatchNotification({
      userId: order.payerId,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: `${modeLabel} payment verified`,
      body: `₹${inr} ${modeLabel} payment confirmed for "${title}".`,
      actionUrl: `/jobs/${order.jobId}/pay`,
      entityType: "JOB_PAYMENT",
      entityId: order.orderId,
    }),
    createAndDispatchNotification({
      userId: order.payeeId,
      type: NotificationType.PAYMENT_CONFIRMED,
      title: "Client payment verified",
      body: `₹${inr} ${modeLabel} payment received for "${title}". Split status: ${order.splitStatus}.`,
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

  if (order.paymentMode === PaymentMode.MOCK) {
    const isVerified =
      order.status === PaymentStatus.PAID ||
      order.status === PaymentStatus.PARTIALLY_REFUNDED ||
      order.status === PaymentStatus.REFUNDED;
    return {
      order: serializeOrder(order),
      verified: isVerified,
    };
  }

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
    const {
      order: updated,
      newlyPaid,
      lateAfterCancel,
    } = await applyVerifiedPaymentTransition({
      orderId: order.orderId,
      cfPaymentId: successfulPayment.cf_payment_id ? String(successfulPayment.cf_payment_id) : null,
      cfOrderId: cfOrder.cf_order_id ? String(cfOrder.cf_order_id) : null,
      paidAmountPaise,
      paidAt: successfulPayment.payment_completion_time
        ? new Date(successfulPayment.payment_completion_time)
        : new Date(),
      rawPayload: { cfOrder, cfPayments },
      source: PaymentEventSource.CASHFREE_API,
      actorId: params.auth.user.id,
    });

    if (newlyPaid) {
      await notifyPaymentConfirmed(updated, { lateAfterCancel });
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

  const refreshed = await prisma.$transaction(async (tx) => {
    const updatedOrder = await tx.jobPaymentOrder.update({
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
    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    if (nextStatus !== order.status) {
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: order.paymentMode,
        provider: order.provider,
        eventType: `PAYMENT_${nextStatus}`,
        source: PaymentEventSource.CASHFREE_API,
        previousState,
        nextState,
        amountPaise: order.grossAmountPaise,
        actorId: params.auth.user.id,
        message: `Cashfree verification returned status ${nextStatus}`,
      });
    }
    return updatedOrder;
  });

  return {
    order: serializeOrder(refreshed),
    verified: false,
  };
}

async function assertNoActiveDispute(jobId: string): Promise<void> {
  const prisma = getPrismaClient();
  const activeDispute = await prisma.dispute.findFirst({
    where: {
      jobId,
      status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] },
    },
    select: { id: true },
  });
  if (activeDispute) {
    throw new AppError(
      409,
      "JOB_DISPUTED",
      "Payout splits and settlements are paused while an active dispute is open on this job",
    );
  }
}

export async function triggerOrderSplit(params: { orderId: string; auth: AuthContext }) {
  const prisma = getPrismaClient();
  const gateway = getCashfreeGateway();
  const order = await assertOrderAccess(params.orderId, params.auth);

  if (order.job.jobStatus === JobStatus.CANCELLED) {
    throw new AppError(409, "JOB_CANCELLED", "Cannot split funds for a cancelled job");
  }

  await assertNoActiveDispute(order.jobId);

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
    where: { userId_paymentMode: { userId: order.payeeId, paymentMode: order.paymentMode } },
  });

  if (!makerVendor || makerVendor.status !== VendorStatus.ACTIVE) {
    throw new AppError(
      409,
      "MAKER_PAYOUT_ACCOUNT_REQUIRED",
      "Maker must connect an ACTIVE payout vendor account before splitting funds",
    );
  }

  const splitResponse =
    order.paymentMode === PaymentMode.MOCK
      ? {
          status: "SIMULATED_SUCCESS",
          message: "DEMO MODE: Split recorded locally",
        }
      : await gateway.splitOrderAfterPayment(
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
        splitMode: order.paymentMode === PaymentMode.MOCK ? "MOCK_SPLIT" : "AFTER_PAYMENT",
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

    const updatedOrder = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: SplitOrderStatus.SPLIT_CREATED },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    await recordPaymentEvent(tx, {
      jobId: order.jobId,
      paymentOrderId: order.id,
      paymentMode: order.paymentMode,
      provider: order.provider,
      eventType: "SPLIT_CREATED",
      source:
        order.paymentMode === PaymentMode.MOCK
          ? PaymentEventSource.MOCK_SIMULATION
          : PaymentEventSource.CASHFREE_API,
      previousState,
      nextState,
      amountPaise: order.makerSharePaise,
      actorId: params.auth.user.id,
      message: `Split allocated to vendor ${makerVendor.cashfreeVendorId} (₹${paiseToCashfreeRupees(order.makerSharePaise)})`,
    });

    return updatedOrder;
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

  if (order.paymentMode === PaymentMode.MOCK) {
    return {
      order: serializeOrder(order),
      recon: { simulated: true, splitStatus: order.splitStatus },
    };
  }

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
    where: { userId_paymentMode: { userId: order.payeeId, paymentMode: order.paymentMode } },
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

    const updatedOrder = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: nextStatus },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    if (nextStatus !== order.splitStatus) {
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: order.paymentMode,
        provider: order.provider,
        eventType: `SETTLEMENT_${nextStatus}`,
        source: PaymentEventSource.CASHFREE_API,
        previousState,
        nextState,
        amountPaise: order.makerSharePaise,
        actorId: params.auth.user.id,
        message: `Easy Split recon updated settlement to ${nextStatus}`,
        metadata: { utr: settlement?.transfer_utr ?? null },
      });
    }

    return updatedOrder;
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

  if (order.paymentMode === PaymentMode.MOCK) {
    throw new AppError(
      409,
      "USE_MOCK_SIMULATOR",
      "Use the Demo Payment Simulator endpoints for MOCK orders",
    );
  }

  await assertNoActiveDispute(order.jobId);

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

  if (order.splitSettlement.settlementStatus === SplitOrderStatus.SETTLED) {
    throw new AppError(409, "ALREADY_SETTLED", "This order settlement is already SETTLED");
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

    const updatedOrder = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: { splitStatus: mappedStatus },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    await recordPaymentEvent(tx, {
      jobId: order.jobId,
      paymentOrderId: order.id,
      paymentMode: order.paymentMode,
      provider: order.provider,
      eventType: `SANDBOX_SETTLEMENT_${params.status}`,
      source: PaymentEventSource.CASHFREE_API,
      previousState,
      nextState,
      amountPaise: order.makerSharePaise,
      actorId: params.auth.user.id,
      message: `Cashfree Sandbox settlement simulation set status to ${mappedStatus}`,
    });

    return updatedOrder;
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

  const refundId = `${order.paymentMode === PaymentMode.MOCK ? "mockref_" : "cosref_"}${crypto.randomBytes(6).toString("hex")}`;
  const postSettlementNotice = order.splitStatus === SplitOrderStatus.SETTLED;

  // Step 1: Lock parent order row and atomically reserve refundable balance
  const reserved = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        jobId: string;
        orderId: string;
        paymentMode: PaymentMode;
        provider: string;
        status: PaymentStatus;
        grossAmountPaise: number;
      }>
    >`
      SELECT "id", "jobId", "orderId", "paymentMode", "provider", "status", "grossAmountPaise"
      FROM "job_payment_orders"
      WHERE "id" = ${order.id}
      FOR UPDATE
    `;

    const lockedOrder = locked[0];
    if (!lockedOrder) {
      throw new AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Payment order not found");
    }

    if (
      lockedOrder.status !== PaymentStatus.PAID &&
      lockedOrder.status !== PaymentStatus.PARTIALLY_REFUNDED
    ) {
      throw new AppError(409, "ORDER_NOT_REFUNDABLE", "Only verified paid orders can be refunded");
    }

    const activeAgg = await tx.jobRefund.aggregate({
      where: {
        paymentOrderId: lockedOrder.id,
        status: { in: [RefundStatus.SUCCESS, RefundStatus.PENDING] },
      },
      _sum: { amountPaise: true },
    });

    const committedPaise = activeAgg._sum.amountPaise ?? 0;
    const remainingPaise = lockedOrder.grossAmountPaise - committedPaise;
    if (remainingPaise <= 0) {
      throw new AppError(
        409,
        "NO_REFUNDABLE_BALANCE",
        "This payment order has already been fully refunded or has a pending full refund",
      );
    }

    const requestedPaise = params.input.amountPaise ?? remainingPaise;
    if (requestedPaise > remainingPaise) {
      throw new AppError(
        400,
        "REFUND_EXCEEDS_BALANCE",
        `Refund amount exceeds remaining refundable balance (${remainingPaise} paise)`,
      );
    }

    const row = await tx.jobRefund.create({
      data: {
        paymentOrderId: lockedOrder.id,
        refundId,
        amountPaise: requestedPaise,
        reason: params.input.reason,
        sandboxSimulationStatus: params.input.sandboxSimulationStatus ?? null,
        status: RefundStatus.PENDING,
        initiatedById: params.auth.user.id,
      },
    });

    await syncJobPaymentState(tx, lockedOrder.jobId);

    return {
      refundRowId: row.id,
      refundAmountPaise: requestedPaise,
      lockedOrder,
    };
  });

  // Step 2: Execute external gateway call (or mock gateway) cleanly outside DB lock
  const refundNote = params.input.sandboxSimulationStatus ?? params.input.reason;
  let cfRefund: Record<string, unknown>;
  try {
    cfRefund = await gateway.createRefund(
      order.orderId,
      {
        refund_id: refundId,
        refund_amount: paiseToCashfreeRupees(reserved.refundAmountPaise),
        refund_note: refundNote,
      },
      refundId,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Refund gateway request failed";
    await prisma.$transaction(async (tx) => {
      await tx.jobRefund.update({
        where: { id: reserved.refundRowId },
        data: {
          status: RefundStatus.FAILED,
          failureReason: message,
        },
      });
      const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: order.paymentMode,
        provider: order.provider,
        eventType: "REFUND_FAILED",
        source:
          order.paymentMode === PaymentMode.MOCK
            ? PaymentEventSource.MOCK_SIMULATION
            : PaymentEventSource.CASHFREE_API,
        previousState,
        nextState,
        amountPaise: reserved.refundAmountPaise,
        actorId: params.auth.user.id,
        message: `Refund ${refundId} failed: ${message}`,
      });
    });
    throw error;
  }

  const refundStatus = mapRefundStatus(cfRefund.refund_status);

  const refreshed = await prisma.$transaction(async (tx) => {
    await tx.jobRefund.update({
      where: { id: reserved.refundRowId },
      data: {
        cfRefundId: asOptionalIdString(cfRefund.cf_refund_id),
        status: refundStatus,
        refundArn: typeof cfRefund.refund_arn === "string" ? cfRefund.refund_arn : null,
        processedAt: refundStatus === RefundStatus.SUCCESS ? new Date() : null,
        failureReason: refundStatus === RefundStatus.FAILED ? "Refund declined by gateway" : null,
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

    const updatedOrder = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: {
        refundedAmountPaise: totalRefunded,
        status: nextOrderStatus,
      },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    await recordPaymentEvent(tx, {
      jobId: order.jobId,
      paymentOrderId: order.id,
      paymentMode: order.paymentMode,
      provider: order.provider,
      eventType: `REFUND_${refundStatus}`,
      source:
        order.paymentMode === PaymentMode.MOCK
          ? PaymentEventSource.MOCK_SIMULATION
          : PaymentEventSource.CASHFREE_API,
      previousState,
      nextState,
      amountPaise: reserved.refundAmountPaise,
      actorId: params.auth.user.id,
      message: `${order.paymentMode === PaymentMode.MOCK ? "DEMO SIMULATED: " : ""}Refund ${refundId} recorded as ${refundStatus}${postSettlementNotice ? " (post-settlement adjustment note)" : ""}`,
      metadata: {
        refundId,
        postSettlementNotice,
      },
    });

    return updatedOrder;
  });

  await createAndDispatchNotification({
    userId: order.payeeId,
    type: NotificationType.REFUND_UPDATED,
    title: `${order.paymentMode === PaymentMode.MOCK ? "Demo" : "Sandbox"} refund ${refundStatus.toLowerCase()}`,
    body: `Refund ${refundId} (${refundStatus}) initiated on order ${order.orderId}.`,
    actionUrl: "/earnings",
    entityType: "JOB_REFUND",
    entityId: refundId,
  }).catch(() => undefined);

  return {
    order: serializeOrder(refreshed),
    refund: serializeRefund(
      refreshed.refunds.find((r) => r.refundId === refundId) ?? refreshed.refunds[0]!,
    ),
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

  if (order.paymentMode === PaymentMode.MOCK) {
    return { order: serializeOrder(order) };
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

    const updatedOrder = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: {
        refundedAmountPaise: totalRefunded,
        status: nextOrderStatus,
      },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    if (nextRefundStatus !== existingRefund.status) {
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: order.paymentMode,
        provider: order.provider,
        eventType: `REFUND_${nextRefundStatus}`,
        source: PaymentEventSource.CASHFREE_API,
        previousState,
        nextState,
        amountPaise: existingRefund.amountPaise,
        actorId: params.auth.user.id,
        message: `Synced refund ${existingRefund.refundId}: ${nextRefundStatus}`,
      });
    }

    return updatedOrder;
  });

  return {
    order: serializeOrder(refreshed),
  };
}

export async function simulateMockOrderAction(params: {
  orderId: string;
  auth: AuthContext;
  input: MockOrderSimulationInput;
  allowParticipantInDev?: boolean;
}) {
  if (env.nodeEnv === "production") {
    throw new AppError(
      403,
      "MOCK_FORBIDDEN_IN_PRODUCTION",
      "Simulated payment actions cannot be executed in production",
    );
  }
  if (env.paymentMode !== "mock") {
    throw new AppError(
      409,
      "MOCK_MODE_NOT_ACTIVE",
      "Simulated order transitions require PAYMENT_MODE=mock",
    );
  }

  const order = await assertOrderAccess(params.orderId, params.auth);
  if (order.paymentMode !== PaymentMode.MOCK) {
    throw new AppError(
      403,
      "CANNOT_SIMULATE_NON_MOCK_ORDER",
      "Refusing to simulate payment/settlement on a non-MOCK Cashfree Sandbox order",
    );
  }

  const isAdmin = params.auth.user.platformRole === PlatformRole.PLATFORM_ADMIN;
  if (!isAdmin && !params.allowParticipantInDev) {
    throw new AppError(403, "FORBIDDEN", "Permission denied for mock simulation");
  }

  const prisma = getPrismaClient();
  const action = params.input.action;
  const now = new Date();
  const source = isAdmin ? PaymentEventSource.ADMIN : PaymentEventSource.MOCK_SIMULATION;

  if (action === "PAYMENT_SUCCESS") {
    const {
      order: updated,
      newlyPaid,
      lateAfterCancel,
    } = await applyVerifiedPaymentTransition({
      orderId: order.orderId,
      cfPaymentId: `mock_pay_${crypto.randomBytes(4).toString("hex")}`,
      cfOrderId: order.cfOrderId ?? `mock_ord_${order.orderId}`,
      paidAmountPaise: order.grossAmountPaise,
      paidAt: now,
      rawPayload: { simulated: true, action, reason: params.input.reason ?? null },
      source,
      actorId: params.auth.user.id,
    });
    if (newlyPaid) {
      await notifyPaymentConfirmed(updated, { lateAfterCancel });
    }
    return { order: serializeOrder(updated), simulatedAction: action };
  }

  if (action === "PAYMENT_PENDING" || action === "PAYMENT_FAILED") {
    if (
      order.status === PaymentStatus.PAID ||
      order.status === PaymentStatus.PARTIALLY_REFUNDED ||
      order.status === PaymentStatus.REFUNDED
    ) {
      throw new AppError(
        409,
        "ALREADY_PAID",
        "Cannot mark an already paid order as pending or failed",
      );
    }

    const nextStatus = action === "PAYMENT_PENDING" ? PaymentStatus.PENDING : PaymentStatus.FAILED;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.jobPaymentOrder.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          failureReason:
            nextStatus === PaymentStatus.FAILED
              ? (params.input.reason ?? "DEMO SIMULATION: Payment failed")
              : null,
          rawLastResponse: toInputJson({ simulated: true, action }),
        },
        include: ORDER_INCLUDE,
      });
      const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: PaymentMode.MOCK,
        provider: "MOCK",
        eventType: action,
        source,
        previousState,
        nextState,
        amountPaise: order.grossAmountPaise,
        actorId: params.auth.user.id,
        message: `DEMO SIMULATED: Order ${order.orderId} marked ${nextStatus}`,
      });
      return saved;
    });

    return { order: serializeOrder(updated), simulatedAction: action };
  }

  if (
    action === "SETTLEMENT_INITIATED" ||
    action === "SETTLEMENT_SUCCESS" ||
    action === "SETTLEMENT_FAILED"
  ) {
    if (order.job.jobStatus === JobStatus.CANCELLED) {
      throw new AppError(409, "JOB_CANCELLED", "Cannot settle funds for a cancelled job");
    }
    await assertNoActiveDispute(order.jobId);

    if (order.status !== PaymentStatus.PAID && order.status !== PaymentStatus.PARTIALLY_REFUNDED) {
      throw new AppError(
        409,
        "PAYMENT_NOT_PAID",
        "Payment must be PAID before simulating maker settlement",
      );
    }
    if (order.splitStatus === SplitOrderStatus.SETTLED) {
      throw new AppError(409, "ALREADY_SETTLED", "This demo settlement is already SETTLED");
    }

    const makerVendor = await prisma.makerPayoutAccount.findUnique({
      where: { userId_paymentMode: { userId: order.payeeId, paymentMode: PaymentMode.MOCK } },
    });
    const vendorId =
      order.splitSettlement?.vendorId ??
      (makerVendor?.status === VendorStatus.ACTIVE ? makerVendor.cashfreeVendorId : null);

    if (!vendorId) {
      throw new AppError(
        409,
        "MAKER_PAYOUT_ACCOUNT_REQUIRED",
        "Maker must have an ACTIVE mock payout account before simulating settlement",
      );
    }

    const mappedSplitStatus =
      action === "SETTLEMENT_SUCCESS"
        ? SplitOrderStatus.SETTLED
        : action === "SETTLEMENT_FAILED"
          ? SplitOrderStatus.FAILED
          : SplitOrderStatus.SETTLEMENT_INITIATED;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.jobSplitSettlement.upsert({
        where: { paymentOrderId: order.id },
        create: {
          paymentOrderId: order.id,
          vendorId,
          splitAmountPaise: order.makerSharePaise,
          commissionAmountPaise: order.platformFeePaise,
          splitMode: "MOCK_SPLIT",
          settlementId: `mockset_${crypto.randomBytes(4).toString("hex")}`,
          utr: action === "SETTLEMENT_SUCCESS" ? `MOCKUTR${Date.now()}` : null,
          settlementStatus: mappedSplitStatus,
          settledAmountPaise: action === "SETTLEMENT_SUCCESS" ? order.makerSharePaise : null,
          settlementInitiatedAt: now,
          settledAt: action === "SETTLEMENT_SUCCESS" ? now : null,
          failureReason:
            action === "SETTLEMENT_FAILED"
              ? (params.input.reason ?? "DEMO SIMULATION: Settlement failed")
              : null,
          rawLastPayload: toInputJson({ simulated: true, action }),
        },
        update: {
          settlementStatus: mappedSplitStatus,
          ...(action === "SETTLEMENT_INITIATED" ? { settlementInitiatedAt: now } : {}),
          ...(action === "SETTLEMENT_SUCCESS"
            ? {
                utr: `MOCKUTR${Date.now()}`,
                settledAmountPaise: order.makerSharePaise,
                settledAt: now,
                failureReason: null,
              }
            : {}),
          ...(action === "SETTLEMENT_FAILED"
            ? { failureReason: params.input.reason ?? "DEMO SIMULATION: Settlement failed" }
            : {}),
          rawLastPayload: toInputJson({ simulated: true, action }),
        },
      });

      const saved = await tx.jobPaymentOrder.update({
        where: { id: order.id },
        data: { splitStatus: mappedSplitStatus },
        include: ORDER_INCLUDE,
      });

      const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
      await recordPaymentEvent(tx, {
        jobId: order.jobId,
        paymentOrderId: order.id,
        paymentMode: PaymentMode.MOCK,
        provider: "MOCK",
        eventType: action,
        source,
        previousState,
        nextState,
        amountPaise: order.makerSharePaise,
        actorId: params.auth.user.id,
        message: `DEMO SIMULATED: Settlement updated to ${mappedSplitStatus}`,
      });

      return saved;
    });

    await createAndDispatchNotification({
      userId: order.payeeId,
      type: NotificationType.SETTLEMENT_UPDATED,
      title: `Demo settlement: ${mappedSplitStatus.replaceAll("_", " ")}`,
      body: `Simulated payout on order ${order.orderId} is now ${mappedSplitStatus}.`,
      actionUrl: "/earnings",
      entityType: "JOB_SETTLEMENT",
      entityId: order.orderId,
    }).catch(() => undefined);

    return { order: serializeOrder(updated), simulatedAction: action };
  }

  // Refund simulations on Mock orders
  if (action === "REFUND_INITIATED") {
    const result = await createOrderRefund({
      orderId: order.orderId,
      auth: params.auth,
      input: {
        amountPaise: params.input.amountPaise,
        reason: params.input.reason ?? "DEMO SIMULATION: Refund initiated",
        sandboxSimulationStatus: "PENDING",
      },
    });
    return { order: result.order, refund: result.refund, simulatedAction: action };
  }

  const targetRefund = params.input.refundId
    ? order.refunds.find((r) => r.refundId === params.input.refundId)
    : order.refunds.find((r) => r.status === RefundStatus.PENDING);

  if (!targetRefund && action === "REFUND_SUCCESS") {
    const result = await createOrderRefund({
      orderId: order.orderId,
      auth: params.auth,
      input: {
        amountPaise: params.input.amountPaise,
        reason: params.input.reason ?? "DEMO SIMULATION: Refund succeeded",
        sandboxSimulationStatus: "SUCCESS",
      },
    });
    return { order: result.order, refund: result.refund, simulatedAction: action };
  }

  if (!targetRefund) {
    throw new AppError(404, "REFUND_NOT_FOUND", "No pending mock refund found to update");
  }

  const nextRefundStatus = action === "REFUND_SUCCESS" ? RefundStatus.SUCCESS : RefundStatus.FAILED;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.jobRefund.update({
      where: { id: targetRefund.id },
      data: {
        status: nextRefundStatus,
        refundArn: nextRefundStatus === RefundStatus.SUCCESS ? `MOCKARN${Date.now()}` : null,
        processedAt: nextRefundStatus === RefundStatus.SUCCESS ? now : null,
        failureReason:
          nextRefundStatus === RefundStatus.FAILED
            ? (params.input.reason ?? "DEMO SIMULATION: Refund failed")
            : null,
      },
    });

    const agg = await tx.jobRefund.aggregate({
      where: { paymentOrderId: order.id, status: RefundStatus.SUCCESS },
      _sum: { amountPaise: true },
    });
    const totalRefunded = agg._sum.amountPaise ?? 0;

    const saved = await tx.jobPaymentOrder.update({
      where: { id: order.id },
      data: {
        refundedAmountPaise: totalRefunded,
        status:
          totalRefunded >= order.grossAmountPaise
            ? PaymentStatus.REFUNDED
            : totalRefunded > 0
              ? PaymentStatus.PARTIALLY_REFUNDED
              : order.status,
      },
      include: ORDER_INCLUDE,
    });

    const { previousState, nextState } = await syncJobPaymentState(tx, order.jobId);
    await recordPaymentEvent(tx, {
      jobId: order.jobId,
      paymentOrderId: order.id,
      paymentMode: PaymentMode.MOCK,
      provider: "MOCK",
      eventType: action,
      source,
      previousState,
      nextState,
      amountPaise: targetRefund.amountPaise,
      actorId: params.auth.user.id,
      message: `DEMO SIMULATED: Refund ${targetRefund.refundId} marked ${nextRefundStatus}`,
    });

    return saved;
  });

  await createAndDispatchNotification({
    userId: order.payerId,
    type: NotificationType.REFUND_UPDATED,
    title: `Demo refund: ${nextRefundStatus}`,
    body: `Simulated refund ${targetRefund.refundId} on order ${order.orderId} is now ${nextRefundStatus}.`,
    actionUrl: `/jobs/${order.jobId}/pay`,
    entityType: "JOB_REFUND",
    entityId: targetRefund.refundId,
  }).catch(() => undefined);

  return { order: serializeOrder(updated), simulatedAction: action };
}

export async function getMyEarningsSummary(userId: string) {
  const prisma = getPrismaClient();
  const activeMode = getConfiguredPaymentModeDb();

  const [payoutAccount, orders] = await Promise.all([
    prisma.makerPayoutAccount.findUnique({
      where: { userId_paymentMode: { userId, paymentMode: activeMode } },
    }),
    prisma.jobPaymentOrder.findMany({
      where: { payeeId: userId, paymentMode: activeMode },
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
        paymentMode: PaymentMode.CASHFREE_SANDBOX,
        provider: "CASHFREE",
        eventType,
        orderId,
        vendorId,
        signatureVerified: true,
        payload: toInputJson(parsed),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      await prisma.cashfreeWebhookEvent
        .update({
          where: { eventKey },
          data: {
            isDuplicateAttempt: true,
            duplicateCount: { increment: 1 },
            lastAttemptAt: new Date(),
          },
        })
        .catch(() => undefined);
      return { received: true, duplicate: true, eventType };
    }
    throw error;
  }

  try {
    if (eventType === "PAYMENT_SUCCESS_WEBHOOK" && orderId) {
      const paymentAmountPaise = cashfreeRupeesToPaise(
        (paymentObj.payment_amount ?? orderObj.order_amount) as number | string | undefined,
      );
      const { order, newlyPaid, lateAfterCancel } = await applyVerifiedPaymentTransition({
        orderId,
        cfPaymentId: asOptionalIdString(paymentObj.cf_payment_id),
        cfOrderId: asOptionalIdString(orderObj.cf_order_id),
        paidAmountPaise: paymentAmountPaise,
        paidAt:
          typeof paymentObj.payment_time === "string"
            ? new Date(paymentObj.payment_time)
            : new Date(),
        rawPayload: parsed,
        source: PaymentEventSource.CASHFREE_WEBHOOK,
        fromWebhook: true,
      });
      if (newlyPaid) {
        await notifyPaymentConfirmed(order, { lateAfterCancel });
      }
    } else if (
      (eventType === "PAYMENT_FAILED_WEBHOOK" || eventType === "PAYMENT_USER_DROPPED_WEBHOOK") &&
      orderId
    ) {
      const targetOrder = await prisma.jobPaymentOrder.findUnique({
        where: { orderId },
        select: {
          id: true,
          jobId: true,
          paymentMode: true,
          provider: true,
          grossAmountPaise: true,
        },
      });
      if (targetOrder) {
        const nextStatus =
          eventType === "PAYMENT_USER_DROPPED_WEBHOOK"
            ? PaymentStatus.CANCELLED
            : PaymentStatus.FAILED;
        await prisma.$transaction(async (tx) => {
          await tx.jobPaymentOrder.updateMany({
            where: {
              id: targetOrder.id,
              status: { in: [PaymentStatus.CREATED, PaymentStatus.PENDING] },
            },
            data: {
              status: nextStatus,
              webhookReceivedAt: new Date(),
              failureReason:
                typeof paymentObj.payment_message === "string"
                  ? paymentObj.payment_message
                  : eventType,
              rawLastResponse: toInputJson(parsed),
            },
          });
          const { previousState, nextState } = await syncJobPaymentState(tx, targetOrder.jobId);
          await recordPaymentEvent(tx, {
            jobId: targetOrder.jobId,
            paymentOrderId: targetOrder.id,
            paymentMode: targetOrder.paymentMode,
            provider: targetOrder.provider,
            eventType,
            source: PaymentEventSource.CASHFREE_WEBHOOK,
            previousState,
            nextState,
            amountPaise: targetOrder.grossAmountPaise,
            message: `Cashfree webhook reported ${eventType}`,
          });
        });
      }
    } else if (eventType === "REFUND_STATUS_WEBHOOK" && typeof refundObj.refund_id === "string") {
      const nextRefundStatus = mapRefundStatus(refundObj.refund_status);
      const refundRow = await prisma.jobRefund.findUnique({
        where: { refundId: refundObj.refund_id },
      });

      if (refundRow) {
        let notifyOrder: { payeeId: string; orderId: string } | null = null;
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
              webhookReceivedAt: new Date(),
              status:
                totalRefunded >= parentOrder.grossAmountPaise
                  ? PaymentStatus.REFUNDED
                  : totalRefunded > 0
                    ? PaymentStatus.PARTIALLY_REFUNDED
                    : parentOrder.status,
            },
          });

          const { previousState, nextState } = await syncJobPaymentState(tx, parentOrder.jobId);
          await recordPaymentEvent(tx, {
            jobId: parentOrder.jobId,
            paymentOrderId: parentOrder.id,
            paymentMode: parentOrder.paymentMode,
            provider: parentOrder.provider,
            eventType: `WEBHOOK_REFUND_${nextRefundStatus}`,
            source: PaymentEventSource.CASHFREE_WEBHOOK,
            previousState,
            nextState,
            amountPaise: refundRow.amountPaise,
            message: `Cashfree webhook updated refund ${refundRow.refundId} to ${nextRefundStatus}`,
          });

          if (nextRefundStatus !== refundRow.status) {
            notifyOrder = { payeeId: parentOrder.payeeId, orderId: parentOrder.orderId };
          }
        });

        if (notifyOrder) {
          const target = notifyOrder as { payeeId: string; orderId: string };
          await createAndDispatchNotification({
            userId: target.payeeId,
            type: NotificationType.REFUND_UPDATED,
            title: `Refund ${nextRefundStatus.toLowerCase()}`,
            body: `Refund ${refundObj.refund_id} for order ${target.orderId} updated to ${nextRefundStatus}.`,
            actionUrl: "/earnings",
            entityType: "JOB_REFUND",
            entityId: refundObj.refund_id,
          }).catch(() => undefined);
        }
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
        ? { paymentOrder: { orderId, paymentMode: PaymentMode.CASHFREE_SANDBOX } }
        : vendorId
          ? {
              vendorId,
              settlementStatus: {
                in: [SplitOrderStatus.SPLIT_CREATED, SplitOrderStatus.SETTLEMENT_INITIATED],
              },
              paymentOrder: { paymentMode: PaymentMode.CASHFREE_SANDBOX },
            }
          : null;

      if (splitFilter) {
        const targets = await prisma.jobSplitSettlement.findMany({
          where: splitFilter,
          include: { paymentOrder: true },
          take: 25,
        });

        for (const target of targets) {
          const statusChanged = target.settlementStatus !== mappedSplitStatus;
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
              data: {
                splitStatus: mappedSplitStatus,
                webhookReceivedAt: new Date(),
              },
            });

            const { previousState, nextState } = await syncJobPaymentState(
              tx,
              target.paymentOrder.jobId,
            );
            await recordPaymentEvent(tx, {
              jobId: target.paymentOrder.jobId,
              paymentOrderId: target.paymentOrderId,
              paymentMode: target.paymentOrder.paymentMode,
              provider: target.paymentOrder.provider,
              eventType,
              source: PaymentEventSource.CASHFREE_WEBHOOK,
              previousState,
              nextState,
              amountPaise: target.splitAmountPaise,
              message: `Cashfree settlement webhook (${eventType}) updated status to ${mappedSplitStatus}`,
            });
          });

          if (statusChanged) {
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
