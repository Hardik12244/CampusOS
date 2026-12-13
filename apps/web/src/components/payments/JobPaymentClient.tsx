"use client";

import { load } from "@cashfreepayments/cashfree-js";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Split,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type JobPaymentOrderItem,
  type JobPaymentOverviewResponse,
  type PaymentStatus,
  type RefundStatus,
  type SplitOrderStatus,
} from "@/lib/api";
import { formatInrFromPaise } from "@/lib/assignments";

function getPaymentBadge(status: PaymentStatus): {
  label: string;
  tone: "lime" | "butter" | "coral" | "sky" | "neutral";
} {
  switch (status) {
    case "PAID":
      return { label: "Paid (Sandbox)", tone: "lime" };
    case "PARTIALLY_REFUNDED":
      return { label: "Partially Refunded", tone: "butter" };
    case "REFUNDED":
      return { label: "Refunded", tone: "neutral" };
    case "FAILED":
    case "EXPIRED":
    case "CANCELLED":
      return { label: status.replaceAll("_", " "), tone: "coral" };
    case "PENDING":
      return { label: "Pending Verification", tone: "sky" };
    case "CREATED":
    default:
      return { label: "Checkout Created", tone: "neutral" };
  }
}

function getSplitBadge(status: SplitOrderStatus): {
  label: string;
  tone: "lime" | "butter" | "coral" | "sky" | "lavender" | "neutral";
} {
  switch (status) {
    case "SETTLED":
      return { label: "Settled", tone: "lime" };
    case "SETTLEMENT_INITIATED":
      return { label: "Settlement Initiated", tone: "sky" };
    case "SPLIT_CREATED":
      return { label: "Split Created", tone: "lavender" };
    case "PENDING_SPLIT":
      return { label: "Awaiting Split", tone: "butter" };
    case "FAILED":
    case "REVERSED":
      return { label: status.replaceAll("_", " "), tone: "coral" };
    case "NOT_REQUESTED":
    default:
      return { label: "Not Split Yet", tone: "neutral" };
  }
}

function getRefundBadge(status: RefundStatus): {
  label: string;
  tone: "lime" | "butter" | "coral" | "neutral";
} {
  switch (status) {
    case "SUCCESS":
      return { label: "Refunded", tone: "lime" };
    case "FAILED":
      return { label: "Failed", tone: "coral" };
    case "CANCELLED":
      return { label: "Cancelled", tone: "neutral" };
    case "PENDING":
    default:
      return { label: "Pending", tone: "butter" };
  }
}

export function JobPaymentClient({
  jobId,
  initialOverview,
  returnedOrderId,
}: {
  jobId: string;
  initialOverview: JobPaymentOverviewResponse | null;
  returnedOrderId: string | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [overview, setOverview] = useState<JobPaymentOverviewResponse | null>(initialOverview);
  const [loading, setLoading] = useState(!initialOverview);
  const [customerPhone, setCustomerPhone] = useState("9999999999");
  const [splitAtOrderCreation, setSplitAtOrderCreation] = useState(false);

  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [syncingSplit, setSyncingSplit] = useState(false);
  const [simulatingStatus, setSimulatingStatus] = useState<string | null>(null);

  const [refundInr, setRefundInr] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundSimStatus, setRefundSimStatus] = useState<
    "" | "SUCCESS" | "FAILED" | "PENDING" | "ACTIVE"
  >("SUCCESS");
  const [creatingRefund, setCreatingRefund] = useState(false);
  const [syncingRefundId, setSyncingRefundId] = useState<string | null>(null);

  const autoVerifiedOrderRef = useRef<string | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<JobPaymentOverviewResponse>(
        `/api/payments/jobs/${encodeURIComponent(jobId)}`,
      );
      setOverview(data);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not load job payment details",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [jobId, showToast]);

  useEffect(() => {
    if (initialOverview) {
      return;
    }
    let cancelled = false;
    void apiRequest<JobPaymentOverviewResponse>(`/api/payments/jobs/${encodeURIComponent(jobId)}`)
      .then((data) => {
        if (!cancelled) {
          setOverview(data);
          setLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoading(false);
          showToast({
            tone: "error",
            title: "Could not load job payment details",
            description: error instanceof ApiClientError ? error.message : "Please try again.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialOverview, jobId, showToast]);

  const handleVerifyOrder = useCallback(
    async (orderId: string, silent = false) => {
      setVerifying(true);
      try {
        const res = await apiRequest<{ order: JobPaymentOrderItem; verified: boolean }>(
          `/api/payments/orders/${encodeURIComponent(orderId)}/verify`,
          { method: "POST" },
        );
        await fetchOverview();
        if (res.verified) {
          showToast({
            tone: "success",
            title: "Sandbox payment verified",
            description: `Cashfree order ${orderId} is confirmed PAID.`,
          });
        } else if (!silent) {
          showToast({
            tone: "info",
            title: `Current Cashfree status: ${res.order.status}`,
            description: res.order.failureReason ?? "Payment has not succeeded yet.",
          });
        }
      } catch (error) {
        if (!silent) {
          showToast({
            tone: "error",
            title: "Verification failed",
            description: error instanceof ApiClientError ? error.message : "Please try again.",
          });
        }
      } finally {
        setVerifying(false);
      }
    },
    [fetchOverview, showToast],
  );

  useEffect(() => {
    if (returnedOrderId && autoVerifiedOrderRef.current !== returnedOrderId) {
      autoVerifiedOrderRef.current = returnedOrderId;
      const timer = setTimeout(() => {
        void handleVerifyOrder(returnedOrderId, false);
      }, 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [returnedOrderId, handleVerifyOrder]);

  async function handleStartCheckout() {
    if (!overview) {
      return;
    }
    setPaying(true);
    try {
      const res = await apiRequest<{ order: JobPaymentOrderItem }>(
        `/api/payments/jobs/${encodeURIComponent(jobId)}/orders`,
        {
          method: "POST",
          body: {
            customerPhone: customerPhone.trim() || undefined,
            splitAtOrderCreation,
          },
        },
      );

      if (!res.order.paymentSessionId) {
        throw new Error("Cashfree did not return a payment_session_id for this order.");
      }

      const cashfree = await load({ mode: "sandbox" });

      if (!cashfree) {
        throw new Error("Failed to load Cashfree Sandbox JS SDK.");
      }

      const result = await cashfree.checkout({
        paymentSessionId: res.order.paymentSessionId,
        redirectTarget: "_self",
      });

      if (result?.error) {
        showToast({
          tone: "error",
          title: "Checkout closed or failed",
          description: result.error.message ?? "You can retry or verify order status below.",
        });
        await handleVerifyOrder(res.order.orderId, true);
      }
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not start Cashfree Sandbox checkout",
        description:
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Please check Cashfree Sandbox configuration.",
      });
    } finally {
      setPaying(false);
    }
  }

  async function handleTriggerSplit(orderId: string) {
    setSplitting(true);
    try {
      await apiRequest(`/api/payments/orders/${encodeURIComponent(orderId)}/split`, {
        method: "POST",
      });
      await fetchOverview();
      showToast({
        tone: "success",
        title: "Easy Split allocation created",
        description: "Maker share has been allocated to the Easy Split vendor in Sandbox.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not create Easy Split",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSplitting(false);
    }
  }

  async function handleSyncSplit(orderId: string) {
    setSyncingSplit(true);
    try {
      await apiRequest(`/api/payments/orders/${encodeURIComponent(orderId)}/sync-split`, {
        method: "POST",
      });
      await fetchOverview();
      showToast({
        tone: "info",
        title: "Synced split & settlement details from Cashfree Sandbox",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not sync Easy Split status",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSyncingSplit(false);
    }
  }

  async function handleSimulateSettlement(
    orderId: string,
    status: "INITIATED" | "SUCCESS" | "FAILED",
  ) {
    setSimulatingStatus(status);
    try {
      await apiRequest(`/api/payments/orders/${encodeURIComponent(orderId)}/simulate-settlement`, {
        method: "POST",
        body: { status },
      });
      await fetchOverview();
      showToast({
        tone: "success",
        title: `Simulated settlement: ${status}`,
        description: "Cashfree Sandbox settlement status updated.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Settlement simulation failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSimulatingStatus(null);
    }
  }

  async function handleCreateRefund(event: FormEvent, order: JobPaymentOrderItem) {
    event.preventDefault();
    const cleanedReason = refundReason.trim();
    if (cleanedReason.length < 4) {
      showToast({
        tone: "error",
        title: "Refund reason required",
        description: "Enter at least 4 characters explaining the refund.",
      });
      return;
    }

    let amountPaise: number | undefined;
    if (refundInr.trim()) {
      const parsed = Number(refundInr.trim());
      if (!Number.isFinite(parsed) || parsed <= 0) {
        showToast({ tone: "error", title: "Enter a valid positive INR amount" });
        return;
      }
      amountPaise = Math.round(parsed * 100);
    }

    setCreatingRefund(true);
    try {
      await apiRequest(`/api/payments/orders/${encodeURIComponent(order.orderId)}/refunds`, {
        method: "POST",
        body: {
          amountPaise,
          reason: cleanedReason,
          ...(refundSimStatus ? { sandboxSimulationStatus: refundSimStatus } : {}),
        },
      });
      setRefundInr("");
      setRefundReason("");
      await fetchOverview();
      router.refresh();
      showToast({
        tone: "success",
        title: "Sandbox refund requested",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Refund request failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setCreatingRefund(false);
    }
  }

  async function handleSyncRefund(orderId: string, refundId: string) {
    setSyncingRefundId(refundId);
    try {
      await apiRequest(
        `/api/payments/orders/${encodeURIComponent(orderId)}/refunds/${encodeURIComponent(refundId)}/sync`,
        { method: "POST" },
      );
      await fetchOverview();
      showToast({ tone: "info", title: "Refund status synced from Cashfree Sandbox" });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not sync refund status",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSyncingRefundId(null);
    }
  }

  if (loading || !overview) {
    return (
      <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <Card padding="lg" className="text-sm text-[#57534E]">
            Loading Cashfree Sandbox payment overview...
          </Card>
        </div>
      </div>
    );
  }

  const { sandbox, job, breakdown, makerPayoutReady, makerVendorStatus, activeOrder, orders } =
    overview;
  const isRequester = job.viewerRole === "REQUESTER";
  const isPaid =
    activeOrder?.status === "PAID" ||
    activeOrder?.status === "PARTIALLY_REFUNDED" ||
    activeOrder?.status === "REFUNDED";
  const remainingRefundablePaise = activeOrder
    ? Math.max(0, activeOrder.grossAmountPaise - activeOrder.refundedAmountPaise)
    : 0;

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/jobs/${job.id}`}
            className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Job Workspace
          </Link>

          <Badge tone="butter">
            <FlaskConical className="h-3.5 w-3.5" />
            Cashfree Sandbox Only · {sandbox.apiVersion}
          </Badge>
        </div>

        {/* Sandbox Notice Banner */}
        <Card tone="butter" padding="md" className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#5C4800]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Cashfree Sandbox Environment (No Real Money)
          </div>
          <p className="text-xs leading-relaxed text-[#5C4800]">
            All checkouts, splits, refunds, and settlements run strictly against{" "}
            <code className="rounded bg-white/70 px-1 py-0.5 font-mono">{sandbox.baseUrl}</code>.
            Payment success is verified server-side via Cashfree REST APIs / signed webhooks before
            recording <code className="font-mono">PAID</code>. Sandbox settlement simulation does
            not prove live marketplace approval or production hold-until-client-approval escrow.
          </p>
          {!sandbox.configured && (
            <p className="mt-1 rounded-xl border border-[#F0DC7B] bg-white px-3 py-2 text-xs font-medium text-[#991B1B]">
              Backend Cashfree Sandbox credentials (`CASHFREE_CLIENT_ID` / `CASHFREE_CLIENT_SECRET`)
              are not configured yet in `.env`.
            </p>
          )}
        </Card>

        {/* Job Payment Summary + Split Breakdown */}
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                Assignment Payment & Easy Split Breakdown
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#171717]">
                {job.title}
              </h1>
            </div>
            {activeOrder && (
              <Badge tone={getPaymentBadge(activeOrder.status).tone}>
                {getPaymentBadge(activeOrder.status).label}
              </Badge>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <IndianRupee className="h-3.5 w-3.5" />
                Total Order Amount
              </p>
              <p className="mt-1 text-xl font-semibold text-[#171717]">
                {formatInrFromPaise(breakdown.grossAmountPaise)}
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">Stored in integer paise</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="text-xs font-medium text-[#78716C]">
                Platform Fee ({(breakdown.platformFeeBps / 100).toFixed(2).replace(/\.00$/, "")}%)
              </p>
              <p className="mt-1 text-xl font-semibold text-[#171717]">
                {formatInrFromPaise(breakdown.platformFeePaise)}
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">Retained by platform merchant</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFDF2] p-4">
              <p className="text-xs font-medium text-[#3F6212]">Maker Share (Easy Split)</p>
              <p className="mt-1 text-xl font-semibold text-[#171717]">
                {formatInrFromPaise(breakdown.makerSharePaise)}
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">
                Vendor status: {makerVendorStatus ?? "Not linked"}
              </p>
            </div>
          </div>

          {/* Client Checkout Panel */}
          {isRequester && !isPaid && job.jobStatus !== "CANCELLED" && (
            <div className="space-y-4 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#171717]">
                    Pay with Cashfree Hosted Checkout (Sandbox)
                  </h2>
                  <p className="mt-0.5 text-xs text-[#57534E]">
                    Use Cashfree Sandbox test instruments (e.g., UPI `testsuccess@gocash`) and
                    return here for backend verification.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="cf-customer-phone"
                  label="Test customer phone (required by Cashfree)"
                  helperText="10-digit Indian mobile number for sandbox checkout."
                >
                  <Input
                    id="cf-customer-phone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="9999999999"
                  />
                </FormField>

                <div className="flex items-center gap-2.5 pt-2 sm:pt-7">
                  <input
                    id="split-at-order"
                    type="checkbox"
                    checked={splitAtOrderCreation}
                    disabled={!makerPayoutReady}
                    onChange={(e) => setSplitAtOrderCreation(e.target.checked)}
                    className="h-4 w-4 accent-[#171717]"
                  />
                  <label htmlFor="split-at-order" className="text-xs text-[#171717]">
                    Attach static <code className="font-mono">order_splits</code> at order creation
                    {!makerPayoutReady && " (maker must link active Easy Split vendor first)"}
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="lime"
                  size="lg"
                  loading={paying}
                  disabled={!sandbox.configured}
                  onClick={() => void handleStartCheckout()}
                >
                  <CreditCard className="h-4 w-4" />
                  Pay {formatInrFromPaise(breakdown.grossAmountPaise)} in Sandbox
                </Button>

                {activeOrder && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={verifying}
                    onClick={() => void handleVerifyOrder(activeOrder.orderId, false)}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Verify Latest Order ({activeOrder.orderId})
                  </Button>
                )}
              </div>
            </div>
          )}

          {!isRequester && !isPaid && (
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 text-sm text-[#57534E]">
              Waiting for the requester to complete Cashfree Sandbox payment. Make sure your{" "}
              <Link href="/earnings" className="font-semibold text-[#171717] underline">
                Easy Split Payout Account
              </Link>{" "}
              is active so splits can settle to your vendor ID.
            </div>
          )}
        </Card>

        {/* Verified Payment, Easy Split & Sandbox Settlement Simulation */}
        {activeOrder && (
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isPaid ? (
                  <CheckCircle2 className="h-5 w-5 text-[#3F6212]" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-[#B45309]" />
                )}
                <h2 className="text-lg font-semibold text-[#171717]">
                  Order & Easy Split Lifecycle
                </h2>
              </div>
              <Badge tone={getSplitBadge(activeOrder.splitStatus).tone}>
                {getSplitBadge(activeOrder.splitStatus).label}
              </Badge>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 space-y-1">
                <p className="text-[#78716C]">Order ID</p>
                <p className="font-mono font-semibold text-[#171717]">{activeOrder.orderId}</p>
                {activeOrder.cfPaymentId && (
                  <p className="text-[#57534E]">
                    CF Payment ID: <span className="font-mono">{activeOrder.cfPaymentId}</span>
                  </p>
                )}
                {activeOrder.paidAt && (
                  <p className="text-[#57534E]">
                    Verified Paid: <LocalDateTime iso={activeOrder.paidAt} />
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 space-y-1">
                <p className="text-[#78716C]">Easy Split Vendor & Settlement</p>
                <p className="font-mono font-semibold text-[#171717]">
                  {activeOrder.splitSettlement?.vendorId ?? "Not assigned yet"}
                </p>
                {activeOrder.splitSettlement?.settlementId && (
                  <p className="text-[#57534E]">
                    Settlement ID:{" "}
                    <span className="font-mono">{activeOrder.splitSettlement.settlementId}</span>
                  </p>
                )}
                {activeOrder.splitSettlement?.utr && (
                  <p className="text-[#3F6212]">
                    UTR: <span className="font-mono">{activeOrder.splitSettlement.utr}</span>
                  </p>
                )}
                {activeOrder.splitSettlement?.settledAt && (
                  <p className="text-[#57534E]">
                    Settled: <LocalDateTime iso={activeOrder.splitSettlement.settledAt} />
                  </p>
                )}
              </div>
            </div>

            {isPaid && (
              <div className="flex flex-wrap items-center gap-2.5 border-t border-[#F0EFEA] pt-4">
                {(!activeOrder.splitSettlement ||
                  activeOrder.splitStatus === "PENDING_SPLIT" ||
                  activeOrder.splitStatus === "NOT_REQUESTED") && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={splitting}
                    onClick={() => void handleTriggerSplit(activeOrder.orderId)}
                  >
                    <Split className="h-3.5 w-3.5" />
                    Split After Payment (Easy Split)
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={syncingSplit}
                  onClick={() => void handleSyncSplit(activeOrder.orderId)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync Settlement Recon
                </Button>

                {activeOrder.splitSettlement && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={simulatingStatus === "INITIATED"}
                      onClick={() =>
                        void handleSimulateSettlement(activeOrder.orderId, "INITIATED")
                      }
                    >
                      Simulate Initiated
                    </Button>
                    <Button
                      type="button"
                      variant="lime"
                      size="sm"
                      loading={simulatingStatus === "SUCCESS"}
                      onClick={() => void handleSimulateSettlement(activeOrder.orderId, "SUCCESS")}
                    >
                      Simulate Settled
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={simulatingStatus === "FAILED"}
                      onClick={() => void handleSimulateSettlement(activeOrder.orderId, "FAILED")}
                    >
                      Simulate Failed
                    </Button>
                  </>
                )}
              </div>
            )}
          </Card>
        )}

        {/* Test Refunds */}
        {activeOrder && isPaid && (
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-[#171717]">Sandbox Test Refunds</h2>
                <p className="text-xs text-[#57534E]">
                  Remaining refundable: {formatInrFromPaise(remainingRefundablePaise)}
                </p>
              </div>
              <Badge tone="neutral">
                Refunded: {formatInrFromPaise(activeOrder.refundedAmountPaise)}
              </Badge>
            </div>

            {isRequester && remainingRefundablePaise > 0 && (
              <form
                onSubmit={(e) => void handleCreateRefund(e, activeOrder)}
                className="space-y-4 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="refund-inr"
                    label="Refund amount (INR)"
                    helperText="Leave blank for full remaining refundable balance."
                  >
                    <Input
                      id="refund-inr"
                      type="number"
                      step="0.01"
                      min="1"
                      value={refundInr}
                      onChange={(e) => setRefundInr(e.target.value)}
                      placeholder={(remainingRefundablePaise / 100).toFixed(2)}
                    />
                  </FormField>

                  <FormField
                    id="refund-sim"
                    label="Sandbox simulation refund_note"
                    helperText="Cashfree Sandbox simulates refund outcome from this note keyword."
                  >
                    <select
                      id="refund-sim"
                      value={refundSimStatus}
                      onChange={(e) =>
                        setRefundSimStatus(
                          e.target.value as "" | "SUCCESS" | "FAILED" | "PENDING" | "ACTIVE",
                        )
                      }
                      className="h-11 w-full rounded-2xl border border-[#E7E5E0] bg-white px-3.5 text-sm text-[#171717] focus:border-[#171717] focus:outline-none"
                    >
                      <option value="SUCCESS">SUCCESS (Immediate Sandbox Refund)</option>
                      <option value="PENDING">PENDING</option>
                      <option value="FAILED">FAILED</option>
                      <option value="">Use reason text directly</option>
                    </select>
                  </FormField>
                </div>

                <FormField id="refund-reason" label="Refund reason">
                  <Textarea
                    id="refund-reason"
                    rows={2}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Reason recorded in CampusOS PostgreSQL ledger..."
                  />
                </FormField>

                <Button type="submit" variant="danger" size="sm" loading={creatingRefund}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Issue Sandbox Refund
                </Button>
              </form>
            )}

            {activeOrder.refunds.length > 0 && (
              <div className="divide-y divide-[#F0EFEA] rounded-2xl border border-[#E7E5E0]">
                {activeOrder.refunds.map((ref) => (
                  <div
                    key={ref.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#171717]">
                          {ref.refundId}
                        </span>
                        <Badge tone={getRefundBadge(ref.status).tone}>
                          {getRefundBadge(ref.status).label}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[#57534E]">
                        {formatInrFromPaise(ref.amountPaise)} · {ref.reason}
                      </p>
                      {ref.refundArn && (
                        <p className="mt-0.5 text-[#78716C]">ARN: {ref.refundArn}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={syncingRefundId === ref.refundId}
                      onClick={() => void handleSyncRefund(activeOrder.orderId, ref.refundId)}
                    >
                      Sync
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {orders.length > 1 && (
          <Card padding="md" className="space-y-2">
            <h3 className="text-sm font-semibold text-[#171717]">Order Attempt History</h3>
            <div className="divide-y divide-[#F0EFEA] text-xs">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="font-mono text-[#171717]">{ord.orderId}</span>
                  <div className="flex items-center gap-2">
                    <span>{formatInrFromPaise(ord.grossAmountPaise)}</span>
                    <Badge tone={getPaymentBadge(ord.status).tone}>
                      {getPaymentBadge(ord.status).label}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
