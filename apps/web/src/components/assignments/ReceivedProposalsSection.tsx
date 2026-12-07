"use client";

import {
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Inbox,
  RefreshCw,
  TrendingDown,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useRealtime } from "@/components/RealtimeProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestItem,
  type BidItem,
  type BidSortOption,
  type BidStatus,
  type BidsListResponse,
  type BidsListSummary,
  type BidsMarketInsights,
} from "@/lib/api";
import { formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { BidStatusBadge } from "./BidStatusBadge";
import { LocalDateTime } from "./LocalDateTime";

type StatusFilter = "ALL" | BidStatus;

function describeBudgetDelta(proposedPaise: number, budgetPaise: number): string {
  const diff = proposedPaise - budgetPaise;
  if (diff === 0) return "Matches current budget";
  if (diff < 0) return `${formatInrFromPaise(Math.abs(diff))} under budget`;
  return `${formatInrFromPaise(diff)} above budget`;
}

export function ReceivedProposalsSection({
  request,
  currentUserId,
}: {
  request: AssignmentRequestItem;
  currentUserId?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { joinAssignment, leaveAssignment, subscribe } = useRealtime();

  const isRequestCreator =
    currentUserId && request.requesterId ? request.requesterId === currentUserId : request.isOwner;

  const [sort, setSort] = useState<BidSortOption>("price_asc");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [bids, setBids] = useState<BidItem[]>([]);
  const [summary, setSummary] = useState<BidsListSummary>({
    pendingCount: 0,
    acceptedCount: 0,
    rejectedCount: 0,
    withdrawnCount: 0,
    activeProposalCount: 0,
    totalReceivedEver: 0,
  });
  const [insights, setInsights] = useState<BidsMarketInsights>({
    originalBudgetPaise: request.originalBudgetPaise ?? request.budgetPaise,
    currentBudgetPaise: request.budgetPaise,
    lowestBidPaise: null,
    highestBidPaise: null,
    averageBidPaise: null,
    activeBidCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [acceptTarget, setAcceptTarget] = useState<BidItem | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isRequestCreator) return;
    joinAssignment(request.id);
    const unsubscribe = subscribe("bidding:updated", (payload) => {
      if (payload.requestId === request.id) {
        setReloadTick((t) => t + 1);
      }
    });
    return () => {
      unsubscribe();
      leaveAssignment(request.id);
    };
  }, [isRequestCreator, request.id, joinAssignment, leaveAssignment, subscribe]);

  useEffect(() => {
    if (!isRequestCreator) return;
    if (typeof window !== "undefined" && window.location.hash === "#received-bids") {
      document.getElementById("received-bids")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [isRequestCreator]);

  useEffect(() => {
    if (!isRequestCreator) return;
    const controller = new AbortController();

    async function loadProposals() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          sort,
          status: statusFilter,
          limit: "50",
        });
        const data = await apiRequest<BidsListResponse>(
          `/api/assignment-requests/${encodeURIComponent(request.id)}/bids?${params.toString()}`,
          { signal: controller.signal },
        );
        setBids(data.bids);
        setSummary(data.summary);
        setInsights(data.insights);
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") return;
        setErrorMsg(
          error instanceof ApiClientError
            ? error.message
            : "Could not load received bids right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProposals();
    return () => controller.abort();
  }, [request.id, isRequestCreator, request.budgetPaise, sort, statusFilter, reloadTick]);

  if (!isRequestCreator) {
    return null;
  }

  async function handleAcceptConfirm() {
    if (!acceptTarget) return;
    setAccepting(true);

    try {
      await apiRequest(`/api/bids/${encodeURIComponent(acceptTarget.id)}/accept`, {
        method: "POST",
      });
      setAcceptTarget(null);
      showToast({
        tone: "success",
        title: "Provider selected",
        description: `Job agreement created with ${acceptTarget.provider.fullName}.`,
      });
      setReloadTick((t) => t + 1);
      router.refresh();
    } catch (error) {
      setAcceptTarget(null);
      showToast({
        tone: "error",
        title:
          error instanceof ApiClientError && error.status === 409
            ? "Request already awarded or updated"
            : "Could not accept proposal",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
      setReloadTick((t) => t + 1);
      router.refresh();
    } finally {
      setAccepting(false);
    }
  }

  async function handleRejectBid(bid: BidItem) {
    setRejectingId(bid.id);
    try {
      await apiRequest(`/api/bids/${encodeURIComponent(bid.id)}/reject`, {
        method: "POST",
      });
      showToast({
        tone: "info",
        title: `Proposal from ${bid.provider.fullName} rejected`,
      });
      setReloadTick((t) => t + 1);
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not reject proposal",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
      setReloadTick((t) => t + 1);
    } finally {
      setRejectingId(null);
    }
  }

  const budgetWasEdited = insights.currentBudgetPaise !== insights.originalBudgetPaise;
  const filterTabs: Array<{ value: StatusFilter; label: string; count: number }> = [
    { value: "ALL", label: "All", count: summary.activeProposalCount },
    { value: "PENDING", label: "Active", count: summary.pendingCount },
    { value: "ACCEPTED", label: "Accepted", count: summary.acceptedCount },
    { value: "REJECTED", label: "Rejected", count: summary.rejectedCount },
    { value: "WITHDRAWN", label: "Withdrawn", count: summary.withdrawnCount },
  ];

  return (
    <>
      <Card id="received-bids" padding="lg" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
                <Inbox className="h-4 w-4 text-[#57534E]" />
                Received Bids ({summary.activeProposalCount})
              </h2>
              {summary.pendingCount > 0 && request.status === "OPEN" && (
                <Badge tone="lime">{summary.pendingCount} pending decision</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-[#57534E]">
              Compare proposed prices, student profiles, and timelines before selecting one student.
            </p>
          </div>

          {summary.totalReceivedEver > 0 && (
            <div className="w-full sm:w-44">
              <Select
                aria-label="Sort received bids"
                value={sort}
                onChange={(event) => setSort(event.target.value as BidSortOption)}
              >
                <option value="price_asc">Lowest price first</option>
                <option value="price_desc">Highest price first</option>
                <option value="newest">Newest bids first</option>
                <option value="oldest">Oldest bids first</option>
              </Select>
            </div>
          )}
        </div>

        {/* Budget & Active Market Price Insights */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
            <p className="text-[11px] font-medium text-[#78716C]">Original client budget</p>
            <p className="mt-1 text-sm font-semibold text-[#171717]">
              {formatInrFromPaise(insights.originalBudgetPaise)}
            </p>
            {budgetWasEdited && (
              <p className="mt-0.5 text-[11px] font-medium text-[#2F5200]">
                Current: {formatInrFromPaise(insights.currentBudgetPaise)}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
            <p className="text-[11px] font-medium text-[#78716C]">Lowest active bid</p>
            <p className="mt-1 text-sm font-semibold text-[#171717]">
              {insights.lowestBidPaise !== null ? formatInrFromPaise(insights.lowestBidPaise) : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
            <p className="text-[11px] font-medium text-[#78716C]">Highest active bid</p>
            <p className="mt-1 text-sm font-semibold text-[#171717]">
              {insights.highestBidPaise !== null
                ? formatInrFromPaise(insights.highestBidPaise)
                : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
            <p className="text-[11px] font-medium text-[#78716C]">Average active bid</p>
            <p className="mt-1 text-sm font-semibold text-[#171717]">
              {insights.averageBidPaise !== null
                ? formatInrFromPaise(insights.averageBidPaise)
                : "—"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
            <p className="text-[11px] font-medium text-[#78716C]">Total active bids</p>
            <p className="mt-1 text-sm font-semibold text-[#171717]">{insights.activeBidCount}</p>
            {summary.withdrawnCount > 0 && (
              <p className="mt-0.5 text-[11px] text-[#78716C]">
                {summary.withdrawnCount} withdrawn excluded
              </p>
            )}
          </div>
        </div>

        {summary.totalReceivedEver > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === tab.value
                    ? "border-[#b4df56] bg-[#C8F36A] text-[#171717]"
                    : "border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4"
              >
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] p-4 text-center">
            <p className="text-sm font-medium text-[#7F1D1D]">{errorMsg}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setReloadTick((t) => t + 1)}
              className="mt-3"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : summary.totalReceivedEver === 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-10 w-10" />}
            title="No proposals yet."
            description="Students will be able to submit bids on your request."
          />
        ) : bids.length === 0 && statusFilter === "ALL" && summary.withdrawnCount > 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-10 w-10" />}
            title="All bids have been withdrawn"
            description={`${summary.withdrawnCount} submitted ${
              summary.withdrawnCount === 1 ? "proposal was" : "proposals were"
            } withdrawn by the applicants. You can still inspect them using the Withdrawn filter above.`}
          />
        ) : bids.length === 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-10 w-10" />}
            title="No matching bids for this filter"
            description="Try switching the status filter above to inspect other received bids."
          />
        ) : (
          <div className="space-y-3">
            {request.status === "OPEN" &&
              summary.pendingCount === 0 &&
              summary.rejectedCount > 0 &&
              statusFilter === "ALL" && (
                <div className="rounded-2xl border border-[#F0DC7B] bg-[#FFF6CA] px-4 py-3 text-xs font-medium text-[#5C4800]">
                  No active pending bids remain right now. All {summary.rejectedCount} submitted{" "}
                  {summary.rejectedCount === 1 ? "proposal has" : "proposals have"} been declined.
                </div>
              )}

            {bids.map((bid) => {
              const academicParts = [
                bid.provider.course,
                bid.provider.branch,
                bid.provider.graduationYear ? `Class of ${bid.provider.graduationYear}` : null,
              ].filter(Boolean);

              const isAccepted = bid.status === "ACCEPTED";
              const isPending = bid.status === "PENDING";
              const isLowestActiveBid =
                insights.lowestBidPaise !== null &&
                isPending &&
                bid.proposedPricePaise === insights.lowestBidPaise;

              return (
                <div
                  key={bid.id}
                  className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                    isAccepted
                      ? "border-[#9CD12E] bg-[#ECFAD0]/60"
                      : isLowestActiveBid
                        ? "border-[#CBE48B] bg-[#F7FBEA]"
                        : "border-[#E7E5E0] bg-[#FAFAF8]"
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <Avatar
                        name={bid.provider.fullName}
                        imageUrl={bid.provider.profileImageUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-semibold text-[#171717]">
                            {bid.provider.fullName}
                          </p>
                          <BidStatusBadge status={bid.status} />
                          {isLowestActiveBid && (
                            <Badge tone="lime">
                              <TrendingDown className="h-3 w-3" />
                              Lowest active bid
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#57534E]">
                          @{bid.provider.username} · Submitted <LocalDateTime iso={bid.createdAt} />{" "}
                          ({formatRelativeTime(bid.createdAt)})
                        </p>
                        {academicParts.length > 0 ? (
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#44403C]">
                            <GraduationCap className="h-3.5 w-3.5 text-[#57534E]" />
                            {academicParts.join(" · ")}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-[#78716C]">
                            Academic details not added yet
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 sm:text-right">
                      <p className="text-xl font-semibold tracking-tight text-[#171717]">
                        {formatInrFromPaise(bid.proposedPricePaise)}
                      </p>
                      <p className="text-xs text-[#57534E]">
                        {describeBudgetDelta(bid.proposedPricePaise, insights.currentBudgetPaise)}
                      </p>
                    </div>
                  </div>

                  {bid.provider.bio && (
                    <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#57534E]">
                      Profile bio: {bid.provider.bio}
                    </p>
                  )}

                  <div className="mt-3 rounded-2xl border border-[#E7E5E0] bg-white p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                      Proposal Message
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                      {bid.message}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
                    <Link
                      href={`/profile/${bid.provider.username}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                    >
                      View profile
                      <ExternalLink className="h-3 w-3" />
                    </Link>

                    {request.status === "OPEN" && isPending && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={rejectingId === bid.id}
                          disabled={accepting || rejectingId !== null}
                          onClick={() => void handleRejectBid(bid)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                        <Button
                          variant="lime"
                          size="sm"
                          disabled={accepting || rejectingId !== null}
                          onClick={() => setAcceptTarget(bid)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Accept proposal
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Dialog
        open={Boolean(acceptTarget)}
        onClose={() => {
          if (!accepting) setAcceptTarget(null);
        }}
        title="Confirm provider & job agreement"
        description="Accepting this bid locks the request as AWARDED, rejects all other pending proposals, and creates a confirmed agreement."
      >
        {acceptTarget && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#57534E]">Selected provider</span>
                <span className="font-semibold text-[#171717]">
                  {acceptTarget.provider.fullName} (@{acceptTarget.provider.username})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#57534E]">Agreed price</span>
                <span className="font-semibold text-[#171717]">
                  {formatInrFromPaise(acceptTarget.proposedPricePaise)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#57534E]">Confirmed deadline</span>
                <span className="font-semibold text-[#171717]">
                  <LocalDateTime iso={request.deadline} />
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                disabled={accepting}
                onClick={() => setAcceptTarget(null)}
              >
                Cancel
              </Button>
              <Button variant="lime" loading={accepting} onClick={() => void handleAcceptConfirm()}>
                Confirm & create agreement
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
