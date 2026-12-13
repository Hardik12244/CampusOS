import {
  DisputeStatus,
  JobPaymentState,
  JobStatus,
  type PaymentEventSource,
  PaymentMode,
  PaymentStatus,
  type Prisma,
  RefundStatus,
  SplitOrderStatus,
  type PrismaClient,
} from "@campus-os/database";
import { env } from "../../config/env.js";

type DbClient = PrismaClient | Prisma.TransactionClient;

export function getConfiguredPaymentModeDb(): PaymentMode {
  return env.paymentMode === "sandbox" ? PaymentMode.CASHFREE_SANDBOX : PaymentMode.MOCK;
}

export function getConfiguredProviderName(
  mode: PaymentMode = getConfiguredPaymentModeDb(),
): string {
  return mode === PaymentMode.CASHFREE_SANDBOX ? "CASHFREE" : "MOCK";
}

export function deriveJobPaymentState(params: {
  jobStatus: JobStatus;
  hasActiveDispute: boolean;
  latestOrder: {
    status: PaymentStatus;
    splitStatus: SplitOrderStatus;
    hasPendingRefund: boolean;
  } | null;
}): JobPaymentState {
  if (params.hasActiveDispute) {
    return JobPaymentState.DISPUTED;
  }

  const order = params.latestOrder;
  if (!order) {
    return JobPaymentState.NOT_REQUIRED;
  }

  const isPaidLifecycle =
    order.status === PaymentStatus.PAID ||
    order.status === PaymentStatus.PARTIALLY_REFUNDED ||
    order.status === PaymentStatus.REFUNDED;

  if (isPaidLifecycle) {
    if (order.status === PaymentStatus.REFUNDED) {
      return JobPaymentState.REFUNDED;
    }
    if (order.hasPendingRefund) {
      return JobPaymentState.REFUND_PENDING;
    }
    if (order.splitStatus === SplitOrderStatus.SETTLED) {
      return JobPaymentState.SETTLED;
    }
    if (order.splitStatus === SplitOrderStatus.FAILED) {
      return JobPaymentState.SETTLEMENT_FAILED;
    }
    if (order.splitStatus === SplitOrderStatus.SETTLEMENT_INITIATED) {
      return JobPaymentState.SETTLEMENT_INITIATED;
    }
    if (params.jobStatus === JobStatus.COMPLETED) {
      return order.splitStatus === SplitOrderStatus.SPLIT_CREATED ||
        order.splitStatus === SplitOrderStatus.PENDING_SPLIT
        ? JobPaymentState.SETTLEMENT_PENDING
        : JobPaymentState.APPROVED;
    }
    if (params.jobStatus === JobStatus.REVISION_REQUESTED) {
      return JobPaymentState.REVISION_REQUESTED;
    }
    if (params.jobStatus === JobStatus.SUBMITTED) {
      return JobPaymentState.SUBMITTED;
    }
    if (params.jobStatus === JobStatus.IN_PROGRESS) {
      return JobPaymentState.WORK_IN_PROGRESS;
    }
    return JobPaymentState.PAID;
  }

  switch (order.status) {
    case PaymentStatus.PENDING:
      return JobPaymentState.PAYMENT_PENDING;
    case PaymentStatus.FAILED:
    case PaymentStatus.CANCELLED:
    case PaymentStatus.EXPIRED:
      return JobPaymentState.PAYMENT_FAILED;
    case PaymentStatus.CREATED:
    default:
      return JobPaymentState.AWAITING_PAYMENT;
  }
}

export async function syncJobPaymentState(
  db: DbClient,
  jobId: string,
): Promise<{ previousState: JobPaymentState; nextState: JobPaymentState }> {
  const job = await db.jobAgreement.findUniqueOrThrow({
    where: { id: jobId },
    select: {
      id: true,
      jobStatus: true,
      paymentState: true,
      disputes: {
        where: { status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW] } },
        select: { id: true },
        take: 1,
      },
      paymentOrders: {
        orderBy: [{ createdAt: "desc" }],
        include: {
          refunds: {
            where: { status: RefundStatus.PENDING },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });

  const paidOrder = job.paymentOrders.find(
    (o) =>
      o.status === PaymentStatus.PAID ||
      o.status === PaymentStatus.PARTIALLY_REFUNDED ||
      o.status === PaymentStatus.REFUNDED,
  );
  const representative = paidOrder ?? job.paymentOrders[0] ?? null;

  const nextState = deriveJobPaymentState({
    jobStatus: job.jobStatus,
    hasActiveDispute: job.disputes.length > 0,
    latestOrder: representative
      ? {
          status: representative.status,
          splitStatus: representative.splitStatus,
          hasPendingRefund: representative.refunds.length > 0,
        }
      : null,
  });

  if (nextState !== job.paymentState) {
    await db.jobAgreement.update({
      where: { id: job.id },
      data: { paymentState: nextState },
    });
  }

  return { previousState: job.paymentState, nextState };
}

export async function recordPaymentEvent(
  db: DbClient,
  params: {
    jobId: string;
    paymentOrderId?: string | null;
    disputeId?: string | null;
    paymentMode: PaymentMode;
    provider?: string;
    eventType: string;
    source: PaymentEventSource;
    previousState?: string | null;
    nextState?: string | null;
    amountPaise?: number | null;
    actorId?: string | null;
    message: string;
    metadata?: unknown;
  },
) {
  return db.paymentEvent.create({
    data: {
      jobId: params.jobId,
      paymentOrderId: params.paymentOrderId ?? null,
      disputeId: params.disputeId ?? null,
      paymentMode: params.paymentMode,
      provider: params.provider ?? getConfiguredProviderName(params.paymentMode),
      eventType: params.eventType,
      source: params.source,
      previousState: params.previousState ?? null,
      nextState: params.nextState ?? null,
      amountPaise: params.amountPaise ?? null,
      actorId: params.actorId ?? null,
      message: params.message,
      ...(params.metadata !== undefined
        ? { metadata: JSON.parse(JSON.stringify(params.metadata)) as Prisma.InputJsonValue }
        : {}),
    },
  });
}
