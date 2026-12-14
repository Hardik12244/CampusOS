"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Paperclip,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type JobItem,
  type JobsListResponse,
  type JobStatus,
} from "@/lib/api";
import { CATEGORY_MAP, formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { JobStatusBadge } from "./JobStatusBadge";
import { LocalDateTime } from "./LocalDateTime";

type RoleTab = "ALL" | "REQUESTER" | "PROVIDER";
type StatusFilter = "ALL" | JobStatus;

export function MyJobsView({
  initialAuth,
  initialData,
}: {
  initialAuth: AuthSessionData;
  initialData?: JobsListResponse | null;
}) {
  const activeCollegeId = initialAuth.memberships[0]?.collegeId;

  const [role, setRole] = useState<RoleTab>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);

  const [jobs, setJobs] = useState<JobItem[]>(initialData?.jobs ?? []);
  const [pagination, setPagination] = useState(
    initialData?.pagination ?? {
      total: 0,
      page: 1,
      limit: 12,
      totalPages: 1,
      hasMore: false,
    },
  );
  const [loading, setLoading] = useState(!initialData);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const skipInitialFetchRef = useRef(Boolean(initialData));

  useEffect(() => {
    if (
      skipInitialFetchRef.current &&
      role === "ALL" &&
      statusFilter === "ALL" &&
      page === 1 &&
      reloadTick === 0
    ) {
      skipInitialFetchRef.current = false;
      return;
    }
    skipInitialFetchRef.current = false;
    const controller = new AbortController();

    async function loadJobs() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await apiRequest<JobsListResponse>(
          `/api/jobs?role=${role}&status=${statusFilter}&page=${page}&limit=12`,
          {
            signal: controller.signal,
            ...(activeCollegeId ? { collegeId: activeCollegeId } : {}),
          },
        );
        setJobs(data.jobs);
        setPagination(data.pagination);
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") return;
        setErrorMsg(
          error instanceof ApiClientError ? error.message : "Could not load your jobs right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadJobs();
    return () => controller.abort();
  }, [activeCollegeId, role, statusFilter, page, reloadTick]);

  const roleTabs: Array<{ value: RoleTab; label: string }> = [
    { value: "ALL", label: "All jobs" },
    { value: "REQUESTER", label: "As requester" },
    { value: "PROVIDER", label: "As provider" },
  ];

  const statusFilters: Array<{ value: StatusFilter; label: string }> = [
    { value: "ALL", label: "All statuses" },
    { value: "AWARDED", label: "Awarded" },
    { value: "IN_PROGRESS", label: "In progress" },
    { value: "SUBMITTED", label: "Ready for handover" },
    { value: "HANDOVER_SCHEDULED", label: "Handover scheduled" },
    { value: "AWAITING_MUTUAL_CONFIRMATION", label: "Awaiting confirmation" },
    { value: "REVISION_REQUESTED", label: "Revision requested" },
    { value: "DISPUTED", label: "Disputed" },
    { value: "COMPLETED", label: "Completed" },
    { value: "CANCELLED", label: "Cancelled" },
  ];

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge tone="lime">Delivery & Completion</Badge>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#171717]">My Jobs</h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Track active assignments, submit or review deliverables, approve completed work, and
              leave reviews.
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
              href="/my-bids"
              className="inline-flex h-11 items-center rounded-full bg-[#171717] px-5 text-sm font-medium text-white transition-colors hover:bg-[#2a2a2a]"
            >
              My Bids
            </Link>
          </div>
        </div>

        {/* Role & Status Filters */}
        <div className="space-y-3">
          <div className="inline-flex w-fit flex-wrap gap-1.5 rounded-full border border-[#E7E5E0] bg-white p-1.5 shadow-2xs">
            {roleTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setRole(tab.value);
                  setPage(1);
                }}
                className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  role === tab.value
                    ? "bg-[#C8F36A] text-[#171717]"
                    : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {statusFilters.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setStatusFilter(opt.value);
                  setPage(1);
                }}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === opt.value
                    ? "border-[#171717] bg-[#171717] text-white"
                    : "border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F4F3EF]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Card key={idx} padding="md" className="space-y-3">
                <Skeleton className="h-5 w-36" />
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
        ) : jobs.length === 0 ? (
          <EmptyState
            illustration={<SparkSticker className="h-12 w-12" />}
            title="No jobs match your filters"
            description="When a bid is accepted on an assignment request, the active job workspace appears here for both students."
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
          <div className="space-y-3">
            {jobs.map((job) => {
              const cat = CATEGORY_MAP[job.assignmentRequest.category];
              const otherParticipant =
                job.viewerRole === "REQUESTER" ? job.provider : job.requester;
              const otherRoleLabel = job.viewerRole === "REQUESTER" ? "Provider" : "Requester";

              return (
                <Card key={job.id} padding="md" className="space-y-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <JobStatusBadge status={job.jobStatus} />
                        <Badge tone={cat.tone}>{cat.shortLabel}</Badge>
                        <Badge tone="neutral">
                          {job.viewerRole === "REQUESTER" ? "As requester" : "As provider"}
                        </Badge>
                        {job.pendingCancellation && (
                          <Badge tone="butter">
                            <AlertTriangle className="h-3 w-3" />
                            Cancellation pending
                          </Badge>
                        )}
                      </div>

                      <Link
                        href={`/jobs/${job.id}`}
                        className="block text-lg font-semibold text-[#171717] hover:underline hover:underline-offset-4"
                      >
                        {job.assignmentRequest.title}
                      </Link>

                      <div className="flex flex-wrap items-center gap-4 pt-0.5 text-xs text-[#57534E]">
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={otherParticipant.fullName}
                            imageUrl={otherParticipant.profileImageUrl}
                            size="sm"
                          />
                          <span>
                            {otherRoleLabel}:{" "}
                            <strong className="font-semibold text-[#171717]">
                              {otherParticipant.fullName}
                            </strong>{" "}
                            (@{otherParticipant.username})
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Due <LocalDateTime iso={job.agreedDeadline} />
                        </span>

                        {job.submissionCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="h-3.5 w-3.5" />
                            {job.submissionCount}{" "}
                            {job.submissionCount === 1 ? "delivery" : "deliveries"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <div className="sm:text-right">
                        <p className="text-lg font-semibold text-[#171717]">
                          {formatInrFromPaise(job.agreedPricePaise)}
                        </p>
                        <p className="text-xs text-[#78716C]">
                          Updated {formatRelativeTime(job.lastActivityAt)}
                        </p>
                      </div>

                      <Link
                        href={`/jobs/${job.id}`}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#171717] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2a2a2a]"
                      >
                        Open Job
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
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
    </div>
  );
}
