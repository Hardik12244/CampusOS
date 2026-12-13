"use client";

import {
  Building2,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type MakerEarningsResponse,
  type MakerPayoutAccountItem,
  type SplitOrderStatus,
  type VendorStatus,
} from "@/lib/api";
import { formatInrFromPaise } from "@/lib/assignments";

function getVendorBadge(status: VendorStatus): {
  label: string;
  tone: "lime" | "butter" | "coral" | "neutral";
} {
  switch (status) {
    case "ACTIVE":
      return { label: "Active Vendor", tone: "lime" };
    case "BLOCKED":
      return { label: "Blocked", tone: "coral" };
    case "ACTION_REQUIRED":
      return { label: "Action Required", tone: "butter" };
    case "PENDING":
    default:
      return { label: "Pending", tone: "neutral" };
  }
}

function getSplitStatusTone(status: SplitOrderStatus) {
  switch (status) {
    case "SETTLED":
      return "lime" as const;
    case "SETTLEMENT_INITIATED":
      return "sky" as const;
    case "SPLIT_CREATED":
      return "lavender" as const;
    case "PENDING_SPLIT":
      return "butter" as const;
    case "FAILED":
    case "REVERSED":
      return "coral" as const;
    default:
      return "neutral" as const;
  }
}

export function MakerEarningsClient({
  initialData,
}: {
  initialData: MakerEarningsResponse | null;
}) {
  const { showToast } = useToast();

  const [data, setData] = useState<MakerEarningsResponse | null>(initialData);
  const [loading, setLoading] = useState(!initialData);

  const existingAccount = data?.payoutAccount ?? null;
  const [accountType, setAccountType] = useState<"UPI" | "BANK">(
    existingAccount?.accountType ?? "UPI",
  );
  const [accountHolderName, setAccountHolderName] = useState(
    existingAccount?.accountHolderName ?? "",
  );
  const [phone, setPhone] = useState(existingAccount?.phone ?? "9876543210");
  const [pan, setPan] = useState("ABCDE1234F");
  const [upiVpa, setUpiVpa] = useState(existingAccount?.upiVpa ?? "testsuccess@gocash");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankIfsc, setBankIfsc] = useState(existingAccount?.bankIfsc ?? "HDFC0000001");
  const [scheduleOption, setScheduleOption] = useState(
    String(existingAccount?.scheduleOption ?? 1),
  );
  const [mockVendorOutcome, setMockVendorOutcome] = useState<
    "ACTIVE" | "PENDING" | "ACTION_REQUIRED" | "REJECTED"
  >("ACTIVE");

  const [savingVendor, setSavingVendor] = useState(false);
  const [syncingVendor, setSyncingVendor] = useState(false);
  const [enablingEasySplit, setEnablingEasySplit] = useState(false);
  const [checkingEasySplit, setCheckingEasySplit] = useState(false);
  const [easySplitStatusMsg, setEasySplitStatusMsg] = useState<string | null>(null);
  const [actionOrderId, setActionOrderId] = useState<string | null>(null);

  const refreshEarnings = useCallback(async () => {
    setLoading(true);
    try {
      const fresh = await apiRequest<MakerEarningsResponse>("/api/payments/earnings");
      setData(fresh);
      if (fresh.payoutAccount) {
        setAccountType(fresh.payoutAccount.accountType);
        setAccountHolderName(fresh.payoutAccount.accountHolderName);
        setPhone(fresh.payoutAccount.phone);
        if (fresh.payoutAccount.upiVpa) {
          setUpiVpa(fresh.payoutAccount.upiVpa);
        }
        if (fresh.payoutAccount.bankIfsc) {
          setBankIfsc(fresh.payoutAccount.bankIfsc);
        }
        setScheduleOption(String(fresh.payoutAccount.scheduleOption));
      }
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not load maker earnings",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (initialData) {
      return;
    }
    let cancelled = false;
    void apiRequest<MakerEarningsResponse>("/api/payments/earnings")
      .then((fresh) => {
        if (cancelled) {
          return;
        }
        setData(fresh);
        if (fresh.payoutAccount) {
          setAccountType(fresh.payoutAccount.accountType);
          setAccountHolderName(fresh.payoutAccount.accountHolderName);
          setPhone(fresh.payoutAccount.phone);
          if (fresh.payoutAccount.upiVpa) {
            setUpiVpa(fresh.payoutAccount.upiVpa);
          }
          if (fresh.payoutAccount.bankIfsc) {
            setBankIfsc(fresh.payoutAccount.bankIfsc);
          }
          setScheduleOption(String(fresh.payoutAccount.scheduleOption));
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoading(false);
          showToast({
            tone: "error",
            title: "Could not load maker earnings",
            description: error instanceof ApiClientError ? error.message : "Please try again.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialData, showToast]);

  async function handleEnableEasySplit() {
    setEnablingEasySplit(true);
    try {
      const res = await apiRequest<{ sandboxResponse: Record<string, unknown> }>(
        "/api/payments/sandbox/easy-split/enable",
        { method: "POST" },
      );
      setEasySplitStatusMsg(JSON.stringify(res.sandboxResponse));
      showToast({
        tone: "success",
        title: "Easy Split sandbox enable requested",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not enable Easy Split",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setEnablingEasySplit(false);
    }
  }

  async function handleCheckEasySplit() {
    setCheckingEasySplit(true);
    try {
      const res = await apiRequest<{ sandboxResponse: Record<string, unknown> }>(
        "/api/payments/sandbox/easy-split/status",
      );
      setEasySplitStatusMsg(JSON.stringify(res.sandboxResponse));
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not check Easy Split status",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setCheckingEasySplit(false);
    }
  }

  async function handleSaveVendor(event: FormEvent) {
    event.preventDefault();
    setSavingVendor(true);
    try {
      const res = await apiRequest<{ payoutAccount: MakerPayoutAccountItem }>(
        "/api/payments/vendor",
        {
          method: "PUT",
          body: {
            accountType,
            accountHolderName: accountHolderName.trim(),
            phone: phone.trim(),
            pan: pan.trim().toUpperCase(),
            ...(accountType === "UPI"
              ? { upiVpa: upiVpa.trim().toLowerCase() }
              : {
                  bankAccountNumber: bankAccountNumber.trim(),
                  bankIfsc: bankIfsc.trim().toUpperCase(),
                }),
            scheduleOption: Number(scheduleOption) || 1,
            ...(data?.sandbox.isDemoMode ? { mockVendorOutcome } : {}),
          },
        },
      );
      showToast({
        tone: "success",
        title: "Easy Split vendor saved",
        description: `Vendor ${res.payoutAccount.cashfreeVendorId} (${res.payoutAccount.status}).`,
      });
      await refreshEarnings();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not save vendor account",
        description:
          error instanceof ApiClientError
            ? (error.details?.[0]?.message ?? error.message)
            : "Please check your inputs.",
      });
    } finally {
      setSavingVendor(false);
    }
  }

  async function handleSyncVendor() {
    setSyncingVendor(true);
    try {
      await apiRequest("/api/payments/vendor/sync", { method: "POST" });
      await refreshEarnings();
      showToast({ tone: "info", title: "Vendor status synced from Cashfree Sandbox" });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not sync vendor status",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSyncingVendor(false);
    }
  }

  async function handleOrderAction(
    orderId: string,
    action: "split" | "sync-split" | "simulate-success",
  ) {
    setActionOrderId(orderId);
    try {
      if (action === "split") {
        await apiRequest(`/api/payments/orders/${encodeURIComponent(orderId)}/split`, {
          method: "POST",
        });
      } else if (action === "sync-split") {
        await apiRequest(`/api/payments/orders/${encodeURIComponent(orderId)}/sync-split`, {
          method: "POST",
        });
      } else if (data?.sandbox.isDemoMode) {
        await apiRequest(`/api/payments/mock/orders/${encodeURIComponent(orderId)}/simulate`, {
          method: "POST",
          body: { action: "SETTLEMENT_SUCCESS" },
        });
      } else {
        await apiRequest(
          `/api/payments/orders/${encodeURIComponent(orderId)}/simulate-settlement`,
          { method: "POST", body: { status: "SUCCESS" } },
        );
      }
      await refreshEarnings();
      showToast({ tone: "success", title: "Updated order payout status" });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Order payout action failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setActionOrderId(null);
    }
  }

  if (loading || !data) {
    return (
      <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <Card padding="lg" className="text-sm text-[#57534E]">
            Loading maker earnings and Easy Split payout status...
          </Card>
        </div>
      </div>
    );
  }

  const { sandbox, payoutAccount, summary, orders } = data;
  const isDemoMode = sandbox.isDemoMode;

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge tone={isDemoMode ? "butter" : "sky"}>
              <FlaskConical className="h-3.5 w-3.5" />
              {isDemoMode
                ? "DEMO / SIMULATED PAYMENT MODE · NO REAL MONEY"
                : "Cashfree Easy Split · Sandbox Mode Only"}
            </Badge>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#171717]">
              Maker Earnings & Payouts
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              {isDemoMode
                ? "Configure your simulated demo payout account and preview earnings/payout flows without Cashfree calls."
                : "Configure your sandbox Easy Split vendor profile and monitor split & settlement states."}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => void refreshEarnings()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {/* Sandbox Notice & Easy Split Admin Tools */}
        <Card tone="butter" padding="md" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#5C4800]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {isDemoMode
                ? "DEMO / SIMULATED Payout Environment — Zero Cashfree Calls"
                : "Sandbox Simulation Only — Not Live Payouts"}
            </div>
            {!isDemoMode && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={checkingEasySplit}
                  disabled={!sandbox.configured}
                  onClick={() => void handleCheckEasySplit()}
                >
                  Check Easy Split Status
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={enablingEasySplit}
                  disabled={!sandbox.configured}
                  onClick={() => void handleEnableEasySplit()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Enable Easy Split (Sandbox)
                </Button>
              </div>
            )}
          </div>
          <p className="text-xs text-[#5C4800]">
            {isDemoMode
              ? "Mock vendor accounts and demo transactions are completely isolated from Cashfree Sandbox records and cannot be used in production."
              : "Sandbox Easy Split endpoints let you register test vendors and simulate vendor settlements, but do not substitute for live Cashfree marketplace underwriting or RBI KYC."}
          </p>
          {easySplitStatusMsg && (
            <pre className="overflow-x-auto rounded-xl border border-[#F0DC7B] bg-white/80 p-2.5 font-mono text-[11px] text-[#171717]">
              {easySplitStatusMsg}
            </pre>
          )}
        </Card>

        {/* Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card padding="md" className="space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
              <IndianRupee className="h-3.5 w-3.5" />
              Net Maker Share
            </p>
            <p className="text-2xl font-semibold text-[#171717]">
              {formatInrFromPaise(summary.netMakerSharePaise)}
            </p>
            <p className="text-xs text-[#57534E]">Across {summary.paidOrdersCount} paid jobs</p>
          </Card>

          <Card padding="md" tone="lime" className="space-y-1">
            <p className="text-xs font-medium text-[#3F6212]">Settled (Sandbox)</p>
            <p className="text-2xl font-semibold text-[#171717]">
              {formatInrFromPaise(summary.settledPaise)}
            </p>
            <p className="text-xs text-[#3F6212]">Confirmed via Easy Split / webhook</p>
          </Card>

          <Card padding="md" className="space-y-1">
            <p className="text-xs font-medium text-[#78716C]">Pending Split / Settlement</p>
            <p className="text-2xl font-semibold text-[#171717]">
              {formatInrFromPaise(summary.pendingSettlementPaise)}
            </p>
            <p className="text-xs text-[#57534E]">Awaiting split or settlement cycle</p>
          </Card>

          <Card padding="md" className="space-y-1">
            <p className="text-xs font-medium text-[#78716C]">Platform Fees / Refunded</p>
            <p className="text-2xl font-semibold text-[#171717]">
              {formatInrFromPaise(summary.platformFeesPaise)}
            </p>
            <p className="text-xs text-[#57534E]">
              Refunded: {formatInrFromPaise(summary.refundedPaise)}
            </p>
          </Card>
        </div>

        {/* Maker Easy Split Vendor Onboarding Form */}
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
                <Wallet className="h-5 w-5" />
                Cashfree Easy Split Vendor Account (Sandbox)
              </h2>
              <p className="mt-1 text-xs text-[#57534E]">
                Required to receive automated Easy Split payouts on paid jobs. Full bank account
                numbers are sent only to Cashfree and never stored in plaintext in CampusOS.
              </p>
            </div>
            {payoutAccount && (
              <div className="flex items-center gap-2">
                <Badge tone={getVendorBadge(payoutAccount.status).tone}>
                  <CheckCircle2 className="h-3 w-3" />
                  {getVendorBadge(payoutAccount.status).label}
                </Badge>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={syncingVendor}
                  onClick={() => void handleSyncVendor()}
                >
                  Sync Vendor
                </Button>
              </div>
            )}
          </div>

          {payoutAccount && (
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-4 py-3 text-xs">
              <span>
                Vendor ID:{" "}
                <strong className="font-mono text-[#171717]">
                  {payoutAccount.cashfreeVendorId}
                </strong>
              </span>
              <span>
                Method:{" "}
                <strong>
                  {payoutAccount.accountType === "UPI"
                    ? `UPI (${payoutAccount.upiVpa})`
                    : `Bank (••••${payoutAccount.bankAccountLast4} · ${payoutAccount.bankIfsc})`}
                </strong>
              </span>
              {payoutAccount.failureReason && (
                <span className="font-medium text-[#991B1B]">{payoutAccount.failureReason}</span>
              )}
              {payoutAccount.lastSyncedAt && (
                <span className="text-[#78716C]">
                  Synced <LocalDateTime iso={payoutAccount.lastSyncedAt} />
                </span>
              )}
            </div>
          )}

          <form onSubmit={(e) => void handleSaveVendor(e)} className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAccountType("UPI")}
                className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  accountType === "UPI"
                    ? "bg-[#171717] text-white"
                    : "border border-[#E7E5E0] bg-white text-[#57534E]"
                }`}
              >
                UPI Payout (Sandbox VPA)
              </button>
              <button
                type="button"
                onClick={() => setAccountType("BANK")}
                className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  accountType === "BANK"
                    ? "bg-[#171717] text-white"
                    : "border border-[#E7E5E0] bg-white text-[#57534E]"
                }`}
              >
                <Building2 className="mr-1 inline h-3.5 w-3.5" />
                Bank Account
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="vendor-holder" label="Account holder name">
                <Input
                  id="vendor-holder"
                  required
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="Full name as on bank/UPI"
                />
              </FormField>

              <FormField id="vendor-phone" label="Mobile number (10 digits)">
                <Input
                  id="vendor-phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                />
              </FormField>

              {accountType === "UPI" ? (
                <FormField
                  id="vendor-upi"
                  label="Sandbox UPI VPA"
                  helperText="Example sandbox test VPA: testsuccess@gocash"
                >
                  <Input
                    id="vendor-upi"
                    required
                    value={upiVpa}
                    onChange={(e) => setUpiVpa(e.target.value)}
                    placeholder="testsuccess@gocash"
                  />
                </FormField>
              ) : (
                <>
                  <FormField id="vendor-bank-acc" label="Bank account number">
                    <Input
                      id="vendor-bank-acc"
                      required
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="123456789012"
                    />
                  </FormField>
                  <FormField id="vendor-bank-ifsc" label="IFSC code">
                    <Input
                      id="vendor-bank-ifsc"
                      required
                      value={bankIfsc}
                      onChange={(e) => setBankIfsc(e.target.value)}
                      placeholder="HDFC0000001"
                    />
                  </FormField>
                </>
              )}

              <FormField id="vendor-pan" label="Test PAN (Individual KYC)">
                <Input
                  id="vendor-pan"
                  value={pan}
                  onChange={(e) => setPan(e.target.value)}
                  placeholder="ABCDE1234F"
                />
              </FormField>

              <FormField
                id="vendor-schedule"
                label="Easy Split schedule option"
                helperText="Cashfree settlement schedule ID (default 1)"
              >
                <Input
                  id="vendor-schedule"
                  type="number"
                  min={1}
                  max={10}
                  value={scheduleOption}
                  onChange={(e) => setScheduleOption(e.target.value)}
                />
              </FormField>

              {isDemoMode && (
                <FormField
                  id="vendor-mock-outcome"
                  label="Simulated onboarding outcome (DEMO)"
                  helperText="Reproduce ACTIVE, PENDING, ACTION_REQUIRED, or REJECTED onboarding in mock mode."
                >
                  <select
                    id="vendor-mock-outcome"
                    value={mockVendorOutcome}
                    onChange={(e) =>
                      setMockVendorOutcome(
                        e.target.value as "ACTIVE" | "PENDING" | "ACTION_REQUIRED" | "REJECTED",
                      )
                    }
                    className="h-11 w-full rounded-2xl border border-[#E7E5E0] bg-white px-3.5 text-sm text-[#171717]"
                  >
                    <option value="ACTIVE">ACTIVE (Ready for splits)</option>
                    <option value="PENDING">PENDING (Verification pending)</option>
                    <option value="ACTION_REQUIRED">ACTION_REQUIRED (KYC incomplete)</option>
                    <option value="REJECTED">REJECTED / BLOCKED (Onboarding failure)</option>
                  </select>
                </FormField>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={savingVendor}
              disabled={!sandbox.configured}
            >
              {payoutAccount ? "Update Easy Split Vendor" : "Register Easy Split Vendor"}
            </Button>
          </form>
        </Card>

        {/* Maker Payout Orders List */}
        <Card padding="lg" className="space-y-4">
          <h2 className="text-lg font-semibold text-[#171717]">Job Payments & Split Ledger</h2>
          {orders.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#78716C]">
              No payment orders have been created for your awarded jobs yet.
            </p>
          ) : (
            <div className="divide-y divide-[#F0EFEA] rounded-2xl border border-[#E7E5E0]">
              {orders.map((order) => (
                <div key={order.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/jobs/${order.job.id}/pay`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#171717] hover:underline"
                      >
                        {order.job.title}
                        <ExternalLink className="h-3.5 w-3.5 text-[#78716C]" />
                      </Link>
                      <p className="mt-0.5 text-xs text-[#57534E]">
                        Payer: {order.payer.fullName} (@{order.payer.username}) · Order{" "}
                        <span className="font-mono">{order.orderId}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="neutral">{order.status}</Badge>
                      <Badge tone={getSplitStatusTone(order.splitStatus)}>
                        {order.splitStatus.replaceAll("_", " ")}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#57534E]">
                    <div className="flex flex-wrap gap-4">
                      <span>Gross: {formatInrFromPaise(order.grossAmountPaise)}</span>
                      <span>Platform Fee: {formatInrFromPaise(order.platformFeePaise)}</span>
                      <span className="font-semibold text-[#171717]">
                        Your Share: {formatInrFromPaise(order.makerSharePaise)}
                      </span>
                      {order.splitSettlement?.utr && (
                        <span className="font-mono text-[#3F6212]">
                          UTR: {order.splitSettlement.utr}
                        </span>
                      )}
                    </div>

                    {order.status === "PAID" && (
                      <div className="flex flex-wrap gap-2">
                        {(!order.splitSettlement || order.splitStatus === "PENDING_SPLIT") && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={actionOrderId === order.orderId}
                            onClick={() => void handleOrderAction(order.orderId, "split")}
                          >
                            Split After Payment
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={actionOrderId === order.orderId}
                          onClick={() => void handleOrderAction(order.orderId, "sync-split")}
                        >
                          Sync Recon
                        </Button>
                        {order.splitSettlement && order.splitStatus !== "SETTLED" && (
                          <Button
                            type="button"
                            variant="lime"
                            size="sm"
                            loading={actionOrderId === order.orderId}
                            onClick={() =>
                              void handleOrderAction(order.orderId, "simulate-success")
                            }
                          >
                            Simulate Settled
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
