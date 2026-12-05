"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  FileCheck2,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Input, Textarea } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AgreementsListResponse,
  type AuthSessionData,
  type BidStatus,
  type JobAgreementItem,
  type MyBidItem,
  type MyBidsListResponse,
} from "@/lib/api";
import { CATEGORY_MAP, formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { AgreementSummaryCard } from "./AgreementSummaryCard";
import { BidStatusBadge } from "./BidStatusBadge";
import { LocalDateTime } from "./LocalDateTime";
import { StatusBadge } from "./StatusBadge";

type WorkspaceTab = "BIDS" | "AGREEMENTS";
type BidFilter = "ALL" | BidStatus;
type AgreementRoleFilter = "ALL" | "PROVIDER" | "REQUESTER";

export function MyBidsView({ initialAuth }: { initialAuth: AuthSessionData }) {
  const { showToast } = useToast();
  const activeCollegeId = initialAuth.memberships[0]?.collegeId;

  const [tab, setTab] = useState<WorkspaceTab>("BIDS");
  const [bidFilter, setBidFilter] = useState<BidFilter>("ALL");
  const [roleFilter, setRoleFilter] = useState<AgreementRoleFilter>("ALL");
  const [page, setPage] = useState(1);

  const [bids, setBids] = useState<MyBidItem[]>([]);
  const [agreements, setAgreements] = useState<JobAgreementItem[]>([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
    hasMore: false,
  });

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [editTarget, setEditTarget] = useState<MyBidItem | null>(null);
  const [editPriceRupees, setEditPriceRupees] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [withdrawTarget, setWithdrawTarget] = useState<MyBidItem | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadWorkspace() {
      setLoading(true);
      setErrorMsg(null);
      try {
        if (tab === "BIDS") {
          const data = await apiRequest<MyBidsListResponse>(
            `/api/bids/me?status=${bidFilter}&page=${page}&limit=12`,
            {
              signal: controller.signal,
              ...(activeCollegeId ? { collegeId: activeCollegeId } : {}),
            },
          );
          setBids(data.bids);
          setPagination(data.pagination);
        } else {
          const data = await apiRequest<AgreementsListResponse>(
            `/api/agreements/me?role=${roleFilter}&page=${page}&limit=12`,
            {
              signal: controller.signal,
              ...(activeCollegeId ? { collegeId: activeCollegeId } : {}),
            },
          );
          setAgreements(data.agreements);
          setPagination(data.pagination);
        }
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") return;
        setErrorMsg(
          error instanceof ApiClientError
            ? error.message
            : "Could not load your proposals right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadWorkspace();
    return () => controller.abort();
  }, [activeCollegeId, tab, bidFilter, roleFilter, page, reloadTick]);

  function openEditDialog(bid: MyBidItem) {
    setEditTarget(bid);
    setEditPriceRupees(String(Math.round(bid.proposedPricePaise / 100)));
    setEditMessage(bid.message);
  }

  async function handleEditSave(event: FormEvent) {
    event.preventDefault();
    if (!editTarget) return;

    const rupees = Number(editPriceRupees);
    const cleanedMessage = editMessage.trim();
    if (!Number.isFinite(rupees) || rupees < 1 || cleanedMessage.length < 10) {
      showToast({
        tone: "error",
        title: "Invalid proposal input",
        description: "Provide a price of at least ₹1 and a message of at least 10 characters.",
      });
      return;
    }

    setSavingEdit(true);
    try {
      await apiRequest(`/api/bids/${encodeURIComponent(editTarget.id)}`, {
        method: "PATCH",
        body: {
          proposedPricePaise: Math.round(rupees * 100),
          message: cleanedMessage,
        },
      });
      setEditTarget(null);
      showToast({ tone: "success", title: "Proposal updated" });
      setReloadTick((t) => t + 1);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not update bid",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmWithdraw() {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    try {
      await apiRequest(`/api/bids/${encodeURIComponent(withdrawTarget.id)}/withdraw`, {
        method: "POST",
      });
      setWithdrawTarget(null);
      showToast({ tone: "info", title: "Bid withdrawn" });
      setReloadTick((t) => t + 1);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not withdraw bid",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setWithdrawing(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge tone="lavender">Provider Workspace</Badge>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#171717]">
              My Bids & Agreements
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Track submitted proposals, update pending bids, and view confirmed job agreements.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/assignments"
              className="inline-flex h-11 items-center rounded-full border border-[#E7E5E0] bg-white px-5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
            >
              Browse Marketplace
            </Link>
            <Link
              href="/my-requests"
              className="inline-flex h-11 items-center rounded-full bg-[#171717] px-5 text-sm font-medium text-white transition-colors hover:bg-[#2a2a2a]"
            >
              My Requests
            </Link>
          </div>
        </div>

        {/* Main Workspace Tabs + Sub-Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit gap-1.5 rounded-full border border-[#E7E5E0] bg-white p-1.5 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                setTab("BIDS");
                setPage(1);
              }}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === "BIDS"
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Submitted Bids
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("AGREEMENTS");
                setPage(1);
              }}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === "AGREEMENTS"
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Job Agreements
            </button>
          </div>

          {tab === "BIDS" ? (
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN"] as BidFilter[]).map(
                (val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setBidFilter(val);
                      setPage(1);
                    }}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      bidFilter === val
                        ? "border-[#171717] bg-[#171717] text-white"
                        : "border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F4F3EF]"
                    }`}
                  >
                    {val === "ALL" ? "All bids" : val[0] + val.slice(1).toLowerCase()}
                  </button>
                ),
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { value: "ALL", label: "All agreements" },
                  { value: "PROVIDER", label: "Selected provider" },
                  { value: "REQUESTER", label: "Posted by me" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setRoleFilter(opt.value);
                    setPage(1);
                  }}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    roleFilter === opt.value
                      ? "border-[#171717] bg-[#171717] text-white"
                      : "border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F4F3EF]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Card key={idx} padding="md" className="space-y-3">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </Card>
            ))}
          </div>
        ) : errorMsg ? (
          <Card tone="coral" padding="lg" className="text-center">
            <p className="text-sm font-medium text-[#7F1D1D]">{errorMsg}</p>
            <Button variant="primary" onClick={() => setReloadTick((t) => t + 1)} className="mt-4">
              <RefreshCw className="h-4 w-4" />
              Retry
            </Button>
          </Card>
        ) : tab === "BIDS" ? (
          bids.length === 0 ? (
            <EmptyState
              illustration={<SparkSticker className="h-12 w-12" />}
              title={
                bidFilter === "ALL" ? "No bids submitted yet" : `No ${bidFilter.toLowerCase()} bids`
              }
              description="Browse open assignment requests at your college and submit proposals for work you can complete."
              action={
                <Link
                  href="/assignments"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] hover:bg-[#B9E855]"
                >
                  Explore open requests
                  <ArrowRight className="h-4 w-4" />
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {bids.map((bid) => {
                const cat = CATEGORY_MAP[bid.assignmentRequest.category];
                const canMutate =
                  bid.status === "PENDING" && bid.assignmentRequest.status === "OPEN";

                return (
                  <Card key={bid.id} padding="md" className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <BidStatusBadge status={bid.status} />
                          <Badge tone={cat.tone}>{cat.shortLabel}</Badge>
                          <StatusBadge status={bid.assignmentRequest.status} />
                          <span className="text-xs text-[#78716C]">
                            Submitted {formatRelativeTime(bid.createdAt)}
                          </span>
                        </div>

                        <Link
                          href={`/assignments/${bid.assignmentRequest.id}`}
                          className="block text-lg font-semibold text-[#171717] hover:underline hover:underline-offset-4"
                        >
                          {bid.assignmentRequest.title}
                        </Link>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
                          <span>
                            Requester: {bid.assignmentRequest.requester.fullName} (@
                            {bid.assignmentRequest.requester.username})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3.5 w-3.5" />
                            Due <LocalDateTime iso={bid.assignmentRequest.deadline} />
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 sm:text-right">
                        <p className="text-lg font-semibold text-[#171717]">
                          {formatInrFromPaise(bid.proposedPricePaise)}
                        </p>
                        <p className="text-xs text-[#78716C]">
                          Request budget: {formatInrFromPaise(bid.assignmentRequest.budgetPaise)}
                        </p>
                      </div>
                    </div>

                    <p className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 text-sm leading-relaxed text-[#292524]">
                      {bid.message}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/assignments/${bid.assignmentRequest.id}`}
                        className="inline-flex h-9 items-center rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                      >
                        Open request
                      </Link>

                      <div className="flex flex-wrap items-center gap-2">
                        {bid.agreement && (
                          <Link
                            href={`/agreements/${bid.agreement.id}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#b4df56] bg-[#C8F36A] px-3.5 text-xs font-semibold text-[#171717] hover:bg-[#B9E855]"
                          >
                            <FileCheck2 className="h-3.5 w-3.5" />
                            View agreement
                          </Link>
                        )}

                        {canMutate && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openEditDialog(bid)}
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => setWithdrawTarget(bid)}
                            >
                              <Trash2 className="h-3 w-3" />
                              Withdraw
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )
        ) : agreements.length === 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-12 w-12" />}
            title="No job agreements yet"
            description="When a bid is accepted on a campus assignment request, the confirmed agreement appears here for both students."
            action={
              <Link
                href="/assignments"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] hover:bg-[#B9E855]"
              >
                Browse Marketplace
                <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {agreements.map((agreement) => (
              <AgreementSummaryCard
                key={agreement.id}
                agreement={agreement}
                requestTitle={agreement.assignmentRequest.title}
                viewerRole={agreement.viewerRole}
              />
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between rounded-3xl border border-[#E7E5E0] bg-white px-5 py-3.5">
            <p className="text-xs text-[#57534E]">
              Page {pagination.page} of {pagination.totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!pagination.hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(editTarget)}
        onClose={() => {
          if (!savingEdit) setEditTarget(null);
        }}
        title="Edit your proposal"
        description={editTarget?.assignmentRequest.title}
      >
        <form onSubmit={(event) => void handleEditSave(event)} className="space-y-4">
          <FormField id="dialog-edit-price" label="Proposed price (INR)">
            <Input
              id="dialog-edit-price"
              type="number"
              min={1}
              step="1"
              value={editPriceRupees}
              onChange={(event) => setEditPriceRupees(event.target.value)}
              required
            />
          </FormField>

          <FormField id="dialog-edit-message" label="Proposal message">
            <Textarea
              id="dialog-edit-message"
              rows={4}
              value={editMessage}
              onChange={(event) => setEditMessage(event.target.value)}
              minLength={10}
              maxLength={2000}
              required
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="lime" loading={savingEdit}>
              Save proposal
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(withdrawTarget)}
        onClose={() => {
          if (!withdrawing) setWithdrawTarget(null);
        }}
        title="Withdraw this bid?"
        description={withdrawTarget?.assignmentRequest.title}
      >
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            disabled={withdrawing}
            onClick={() => setWithdrawTarget(null)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={withdrawing}
            onClick={() => void handleConfirmWithdraw()}
          >
            Withdraw bid
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
