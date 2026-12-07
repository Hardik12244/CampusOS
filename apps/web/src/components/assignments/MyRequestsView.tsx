"use client";

import {
  ArrowLeft,
  ArrowRight,
  BellDot,
  CalendarClock,
  CheckCircle2,
  Inbox,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestStatus,
  type AuthSessionData,
  type MyAssignmentRequestItem,
  type MyAssignmentsListResponse,
} from "@/lib/api";
import {
  CATEGORY_MAP,
  formatInrFromPaise,
  formatLocalDateTime,
  formatRelativeTime,
} from "@/lib/assignments";
import { StatusBadge } from "./StatusBadge";

type StatusFilter = "ALL" | AssignmentRequestStatus;

export function MyRequestsView({ initialAuth }: { initialAuth: AuthSessionData }) {
  const { showToast } = useToast();

  const activeCollegeId = initialAuth.memberships[0]?.collegeId;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const [requests, setRequests] = useState<MyAssignmentRequestItem[]>([]);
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
  const [deleteTarget, setDeleteTarget] = useState<MyAssignmentRequestItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMine() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await apiRequest<MyAssignmentsListResponse>(
          `/api/assignment-requests/me?status=${statusFilter}&page=${page}&limit=12`,
          {
            signal: controller.signal,
            ...(activeCollegeId ? { collegeId: activeCollegeId } : {}),
          },
        );
        setRequests(data.requests);
        setPagination(data.pagination);
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") return;
        setErrorMsg(
          error instanceof ApiClientError
            ? error.message
            : "Could not load your requests right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadMine();
    return () => controller.abort();
  }, [activeCollegeId, statusFilter, page, reloadTick]);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/assignment-requests/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        ...(activeCollegeId ? { collegeId: activeCollegeId } : {}),
      });
      setDeleteTarget(null);
      showToast({ tone: "info", title: "Request deleted" });
      setReloadTick((t) => t + 1);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not delete request",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setDeleting(false);
    }
  }

  const tabs: Array<{ value: StatusFilter; label: string }> = [
    { value: "ALL", label: "All" },
    { value: "OPEN", label: "Open" },
    { value: "AWARDED", label: "Awarded" },
    { value: "CLOSED", label: "Closed" },
    { value: "CANCELLED", label: "Cancelled" },
  ];

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge tone="lavender">Personal Workspace</Badge>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#171717]">
              My Assignment Requests
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Track received bids, compare proposed prices, and manage requests you have posted.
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
              href="/assignments/create"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-5 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#B9E855]"
            >
              <Plus className="h-4 w-4" />
              Post a Request
            </Link>
          </div>
        </div>

        <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-[#E7E5E0] bg-white p-1.5 shadow-2xs">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === tab.value
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              {tab.label}
            </button>
          ))}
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
            <div className="mt-4">
              <Button variant="primary" onClick={() => setReloadTick((t) => t + 1)}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
            </div>
          </Card>
        ) : requests.length === 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-12 w-12" />}
            title={
              statusFilter === "ALL"
                ? "You haven't posted any requests yet"
                : `No ${statusFilter.toLowerCase()} requests`
            }
            description="Create an assignment request whenever you need help with handwritten sheets, documentation, slides, or notes."
            action={
              <Link
                href="/assignments/create"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] hover:bg-[#B9E855]"
              >
                <Plus className="h-4 w-4" />
                Post your first request
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {requests.map((item) => {
              const cat = CATEGORY_MAP[item.category];
              const hasActiveBids = item.bidInsights.activeBidCount > 0;
              const budgetEdited = item.originalBudgetPaise !== item.budgetPaise;

              return (
                <Card key={item.id} padding="md">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={cat.tone}>{cat.shortLabel}</Badge>
                        <StatusBadge status={item.status} />
                        {item.unreadBidNotificationCount > 0 && (
                          <Badge tone="lime">
                            <BellDot className="h-3 w-3" />
                            {item.unreadBidNotificationCount}{" "}
                            {item.unreadBidNotificationCount === 1 ? "new bid" : "new bids"}
                          </Badge>
                        )}
                        <span className="text-xs text-[#78716C]">
                          Posted {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <Link
                        href={`/assignments/${item.id}`}
                        className="block text-lg font-semibold text-[#171717] hover:underline hover:underline-offset-4"
                      >
                        {item.title}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#57534E]">
                        <span>
                          Budget:{" "}
                          <strong className="font-semibold text-[#171717]">
                            {formatInrFromPaise(item.budgetPaise)}
                          </strong>
                          {budgetEdited && (
                            <span className="ml-1 text-[#2F5200]">
                              (Original: {formatInrFromPaise(item.originalBudgetPaise)})
                            </span>
                          )}
                          {item.isBudgetFlexible ? " (Flexible)" : ""}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#171717]">
                          <Inbox className="h-3.5 w-3.5 text-[#57534E]" />
                          Received Bids: {item.proposalCount}
                        </span>
                        <span>
                          Pending Decisions:{" "}
                          <strong className="font-semibold text-[#171717]">
                            {item.pendingProposalCount}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Due {formatLocalDateTime(item.deadline)}
                        </span>
                        {item.attachmentCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="h-3.5 w-3.5" />
                            {item.attachmentCount} files
                          </span>
                        )}
                      </div>

                      {hasActiveBids && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-3 py-2 text-xs text-[#44403C]">
                          <span>
                            Lowest active:{" "}
                            <strong className="text-[#171717]">
                              {item.bidInsights.lowestBidPaise !== null
                                ? formatInrFromPaise(item.bidInsights.lowestBidPaise)
                                : "—"}
                            </strong>
                          </span>
                          <span>
                            Highest active:{" "}
                            <strong className="text-[#171717]">
                              {item.bidInsights.highestBidPaise !== null
                                ? formatInrFromPaise(item.bidInsights.highestBidPaise)
                                : "—"}
                            </strong>
                          </span>
                          <span>
                            Average active:{" "}
                            <strong className="text-[#171717]">
                              {item.bidInsights.averageBidPaise !== null
                                ? formatInrFromPaise(item.bidInsights.averageBidPaise)
                                : "—"}
                            </strong>
                          </span>
                        </div>
                      )}

                      {item.status === "AWARDED" && item.selectedProvider && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-[#2F5200]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Selected provider: {item.selectedProvider.fullName} (@
                          {item.selectedProvider.username})
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.agreement && (
                        <Link
                          href={`/agreements/${item.agreement.id}`}
                          className="inline-flex h-9 items-center rounded-full border border-[#b4df56] bg-[#C8F36A] px-3.5 text-xs font-semibold text-[#171717] hover:bg-[#B9E855]"
                        >
                          Agreement
                        </Link>
                      )}
                      <Link
                        href={`/assignments/${item.id}#received-bids`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#b4df56] bg-[#ECFAD0] px-3.5 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#DFF5B4]"
                      >
                        <Inbox className="h-3.5 w-3.5" />
                        View received bids
                      </Link>
                      {item.status !== "CANCELLED" && item.status !== "AWARDED" && (
                        <Link
                          href={`/assignments/${item.id}/edit`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </Link>
                      )}
                      {item.status !== "AWARDED" && (
                        <Button variant="danger" size="sm" onClick={() => setDeleteTarget(item)}>
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}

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
        )}
      </div>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this assignment request?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" and its attachments will be removed from the marketplace.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={() => void handleDelete()}>
            Delete
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
