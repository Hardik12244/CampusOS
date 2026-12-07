"use client";

import {
  ArrowDownRight,
  BarChart3,
  Lock,
  Radio,
  RefreshCw,
  Send,
  TrendingDown,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRealtime } from "@/components/RealtimeProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestItem,
  type BidSortOption,
  type PublicBiddingInsightsResponse,
} from "@/lib/api";
import { formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { LocalDateTime } from "./LocalDateTime";

function formatBudgetDelta(diffPaise: number, label = "original budget"): string {
  if (diffPaise === 0) return `Matches ${label}`;
  if (diffPaise < 0) return `${formatInrFromPaise(Math.abs(diffPaise))} under ${label}`;
  return `${formatInrFromPaise(diffPaise)} above ${label}`;
}

export function MarketBiddingInsights({
  request,
  refreshSignal = 0,
}: {
  request: AssignmentRequestItem;
  refreshSignal?: number;
}) {
  const { isConnected, joinAssignment, leaveAssignment, subscribe } = useRealtime();

  const [sort, setSort] = useState<BidSortOption>("price_asc");
  const [data, setData] = useState<PublicBiddingInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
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
  }, [request.id, joinAssignment, leaveAssignment, subscribe]);

  useEffect(() => {
    if (isConnected) {
      return;
    }
    const interval = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        setReloadTick((t) => t + 1);
      }
    }, 30_000);
    return () => clearInterval(interval);
  }, [isConnected]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadInsights() {
      setLoading((prev) => (data === null ? true : prev));
      setErrorMsg(null);
      try {
        const res = await apiRequest<PublicBiddingInsightsResponse>(
          `/api/assignments/${encodeURIComponent(request.id)}/bidding-insights?sort=${sort}`,
          { signal: controller.signal },
        );
        setData(res);
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") return;
        setErrorMsg(
          error instanceof ApiClientError
            ? error.message
            : "Could not load market bidding insights right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadInsights();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id, request.budgetPaise, request.status, sort, refreshSignal, reloadTick]);

  function handleJumpToProposalForm() {
    const inputEl = document.getElementById("bid-proposed-price");
    if (inputEl) {
      inputEl.scrollIntoView({ behavior: "smooth", block: "center" });
      if (inputEl instanceof HTMLInputElement) {
        inputEl.focus();
      }
    }
  }

  const stats = data?.stats ?? {
    originalBudgetPaise: request.originalBudgetPaise ?? request.budgetPaise,
    currentBudgetPaise: request.budgetPaise,
    lowestBidPaise: null,
    highestBidPaise: null,
    averageBidPaise: null,
    activeBidCount: 0,
  };
  const requestStatus = data?.requestStatus ?? request.status;
  const budgetChanged = stats.currentBudgetPaise !== stats.originalBudgetPaise;
  const isOpen = requestStatus === "OPEN";
  const myPosition = data?.myPosition ?? null;

  return (
    <Card id="market-bidding-insights" padding="lg" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
              <BarChart3 className="h-4 w-4 text-[#57534E]" />
              Market Bidding Insights
            </h2>
            {isOpen ? (
              <Badge tone="lime">Bidding open</Badge>
            ) : requestStatus === "AWARDED" ? (
              <Badge tone="butter">Awarded · Closed</Badge>
            ) : (
              <Badge tone="neutral">{requestStatus.toLowerCase()}</Badge>
            )}
            {isConnected && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DDE8B5] bg-[#F7FBEA] px-2.5 py-0.5 text-[11px] font-medium text-[#2F5200]">
                <Radio className="h-3 w-3" />
                Live
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#57534E]">
            Transparent anonymized pricing across active student bids for this request.
          </p>
        </div>

        {isOpen && !myPosition && (
          <Button variant="lime" size="sm" onClick={handleJumpToProposalForm}>
            <Send className="h-3.5 w-3.5" />
            Submit your proposal
          </Button>
        )}
      </div>

      {!isOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-4 py-3 text-xs text-[#44403C]">
          <span className="flex items-center gap-2 font-medium text-[#171717]">
            <Lock className="h-3.5 w-3.5 text-[#57534E]" />
            {requestStatus === "AWARDED"
              ? "Bidding is closed — the requester has accepted a proposal."
              : `Bidding is closed (${requestStatus.toLowerCase()}).`}
          </span>
          {data?.acceptedBid && (
            <span className="font-semibold text-[#2F5200]">
              Accepted bid: {formatInrFromPaise(data.acceptedBid.proposedPricePaise)}
              {data.acceptedBid.isOwnBid ? " (Your bid)" : ""}
            </span>
          )}
        </div>
      )}

      {loading ? (
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2 h-5 w-14" />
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
      ) : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-medium text-[#78716C]">Client Budget</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">
                {formatInrFromPaise(stats.originalBudgetPaise)}
              </p>
              {budgetChanged && (
                <p className="mt-0.5 text-[11px] font-medium text-[#2F5200]">
                  Current: {formatInrFromPaise(stats.currentBudgetPaise)}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-medium text-[#78716C]">Total Active Bids</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">{stats.activeBidCount}</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-medium text-[#78716C]">Lowest Bid</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">
                {stats.lowestBidPaise !== null ? formatInrFromPaise(stats.lowestBidPaise) : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-medium text-[#78716C]">Highest Bid</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">
                {stats.highestBidPaise !== null ? formatInrFromPaise(stats.highestBidPaise) : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-medium text-[#78716C]">Average Bid</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">
                {stats.averageBidPaise !== null ? formatInrFromPaise(stats.averageBidPaise) : "—"}
              </p>
            </div>

            <div
              className={`rounded-2xl border p-3 ${
                myPosition ? "border-[#b4df56] bg-[#ECFAD0]" : "border-[#E7E5E0] bg-[#FAFAF8]"
              }`}
            >
              <p className="text-[11px] font-medium text-[#57534E]">Your Bid</p>
              <p className="mt-1 text-sm font-semibold text-[#171717]">
                {myPosition
                  ? formatInrFromPaise(myPosition.proposedPricePaise)
                  : data?.myBid
                    ? `${formatInrFromPaise(data.myBid.proposedPricePaise)} (${data.myBid.status.toLowerCase()})`
                    : "Not bid yet"}
              </p>
              {myPosition && (
                <p className="mt-0.5 text-[11px] font-semibold text-[#2F5200]">
                  Rank #{myPosition.rank} of {myPosition.totalActiveBids}
                </p>
              )}
            </div>
          </div>

          {myPosition && (
            <div className="rounded-2xl border border-[#CBE48B] bg-[#F7FBEA] p-4 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#171717]">
                  Your bid: {formatInrFromPaise(myPosition.proposedPricePaise)} · Lowest bid:{" "}
                  {stats.lowestBidPaise !== null ? formatInrFromPaise(stats.lowestBidPaise) : "—"}
                </p>
                <Badge tone="lime">
                  Position #{myPosition.rank} of {myPosition.totalActiveBids}
                </Badge>
              </div>
              <p className="text-[#2F5200]">
                {myPosition.differenceFromLowestPaise === 0
                  ? "Your bid is currently the lowest active offer."
                  : `You are ${formatInrFromPaise(myPosition.differenceFromLowestPaise)} above the lowest bid.`}{" "}
                · {formatBudgetDelta(myPosition.differenceFromOriginalBudgetPaise)}
              </p>
            </div>
          )}

          {/* Other Makers' Bids (strictly anonymized active prices) */}
          <div className="space-y-3 border-t border-[#F4F3EF] pt-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#171717]">
                  Other Makers&apos; Bids ({data?.bids.length ?? 0})
                </h3>
                <p className="text-[11px] text-[#78716C]">
                  Anonymized active bid prices only — competitor profiles and proposal notes remain
                  private.
                </p>
              </div>

              {(data?.bids.length ?? 0) > 1 && (
                <div className="w-full sm:w-44">
                  <Select
                    aria-label="Sort anonymized competing bids"
                    value={sort}
                    onChange={(event) => setSort(event.target.value as BidSortOption)}
                  >
                    <option value="price_asc">Lowest to highest</option>
                    <option value="price_desc">Highest to lowest</option>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </Select>
                </div>
              )}
            </div>

            {!data || data.bids.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E7E5E0] bg-[#FAFAF8] px-4 py-5 text-center text-xs text-[#57534E]">
                {isOpen
                  ? "No active bids yet. Be the first student to propose a price above."
                  : "No active pending bids remain on this request."}
              </div>
            ) : (
              <div className="space-y-2">
                {data.bids.map((bid, index) => (
                  <div
                    key={bid.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                      bid.isOwnBid
                        ? "border-[#9CD12E] bg-[#ECFAD0]/70"
                        : bid.isLowestBid
                          ? "border-[#DDE8B5] bg-[#F7FBEA]"
                          : "border-[#E7E5E0] bg-[#FAFAF8]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex h-7 items-center rounded-full border border-[#E7E5E0] bg-white px-2.5 text-xs font-semibold text-[#171717]">
                        Bid {index + 1}
                      </span>
                      <span className="text-base font-semibold text-[#171717]">
                        {formatInrFromPaise(bid.proposedPricePaise)}
                      </span>
                      {bid.isOwnBid && <Badge tone="lime">Your bid</Badge>}
                      {bid.isLowestBid && (
                        <Badge tone="butter">
                          <TrendingDown className="h-3 w-3" />
                          Lowest bid
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-[#57534E]">
                      <ArrowDownRight className="h-3.5 w-3.5 text-[#78716C]" />
                      <span>
                        Submitted {formatRelativeTime(bid.createdAt)} ·{" "}
                        <LocalDateTime iso={bid.createdAt} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
