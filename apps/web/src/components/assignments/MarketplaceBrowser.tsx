"use client";

import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampusCardSticker, SparkSticker } from "@/components/ui/Illustrations";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiClientError,
  apiRequest,
  type AssignmentCategory,
  type AssignmentDeadlineFilter,
  type AssignmentRequestItem,
  type AssignmentRequestStatus,
  type AssignmentSortOption,
  type AssignmentsListResponse,
  type AuthSessionData,
} from "@/lib/api";
import { ASSIGNMENT_CATEGORIES, DEADLINE_FILTER_OPTIONS, SORT_OPTIONS } from "@/lib/assignments";
import { AssignmentCard } from "./AssignmentCard";

const PAGE_SIZE = 12;

export function MarketplaceBrowser({
  initialAuth,
  initialData,
}: {
  initialAuth: AuthSessionData;
  initialData?: AssignmentsListResponse | null;
}) {
  const memberships = initialAuth.memberships;

  const [activeCollegeId, setActiveCollegeId] = useState(memberships[0]?.collegeId ?? "");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<AssignmentCategory | "">("");
  const [minBudgetRupees, setMinBudgetRupees] = useState("");
  const [maxBudgetRupees, setMaxBudgetRupees] = useState("");
  const [deadlineFilter, setDeadlineFilter] = useState<AssignmentDeadlineFilter>("all");
  const [status, setStatus] = useState<AssignmentRequestStatus>("OPEN");
  const [sort, setSort] = useState<AssignmentSortOption>("newest");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [requests, setRequests] = useState<AssignmentRequestItem[]>(initialData?.requests ?? []);
  const [pagination, setPagination] = useState(
    initialData?.pagination ?? {
      total: 0,
      page: 1,
      limit: PAGE_SIZE,
      totalPages: 1,
      hasMore: false,
    },
  );
  const [loading, setLoading] = useState(!initialData);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const skipInitialFetchRef = useRef(Boolean(initialData));
  const initialCollegeIdRef = useRef(memberships[0]?.collegeId ?? "");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const activeCollege = memberships.find((m) => m.collegeId === activeCollegeId);

  const hasActiveFilters = Boolean(
    debouncedSearch ||
    category ||
    minBudgetRupees.trim() ||
    maxBudgetRupees.trim() ||
    deadlineFilter !== "all" ||
    status !== "OPEN",
  );

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("q", debouncedSearch);
    if (category) params.set("category", category);

    const minNum = Number(minBudgetRupees);
    if (minBudgetRupees.trim() && Number.isFinite(minNum) && minNum >= 0) {
      params.set("minBudgetPaise", String(Math.round(minNum * 100)));
    }
    const maxNum = Number(maxBudgetRupees);
    if (maxBudgetRupees.trim() && Number.isFinite(maxNum) && maxNum >= 0) {
      params.set("maxBudgetPaise", String(Math.round(maxNum * 100)));
    }

    if (deadlineFilter !== "all") params.set("deadlineFilter", deadlineFilter);
    if (status !== "OPEN") params.set("status", status);
    params.set("sort", sort);
    params.set("page", String(page));
    params.set("limit", String(PAGE_SIZE));
    return params.toString();
  }, [
    debouncedSearch,
    category,
    minBudgetRupees,
    maxBudgetRupees,
    deadlineFilter,
    status,
    sort,
    page,
  ]);

  useEffect(() => {
    if (!activeCollegeId) return;
    if (
      skipInitialFetchRef.current &&
      queryString === `sort=newest&page=1&limit=${PAGE_SIZE}` &&
      activeCollegeId === initialCollegeIdRef.current &&
      reloadTick === 0
    ) {
      skipInitialFetchRef.current = false;
      return;
    }
    skipInitialFetchRef.current = false;
    const controller = new AbortController();

    async function loadRequests() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await apiRequest<AssignmentsListResponse>(
          `/api/assignment-requests?${queryString}`,
          {
            signal: controller.signal,
            collegeId: activeCollegeId,
          },
        );
        setRequests(data.requests);
        setPagination(data.pagination);
      } catch (error) {
        if ((error as { name?: string }).name === "AbortError") {
          return;
        }
        setErrorMsg(
          error instanceof ApiClientError
            ? error.message
            : "Could not load assignment requests right now.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadRequests();
    return () => controller.abort();
  }, [activeCollegeId, queryString, reloadTick]);

  const clearAllFilters = useCallback(() => {
    setSearchInput("");
    setDebouncedSearch("");
    setCategory("");
    setMinBudgetRupees("");
    setMaxBudgetRupees("");
    setDeadlineFilter("all");
    setStatus("OPEN");
    setSort("newest");
    setPage(1);
  }, []);

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="lime">
                <SparkSticker className="h-3.5 w-3.5" />
                Campus Marketplace
              </Badge>
              {activeCollege && (
                <Badge tone="sky">
                  <Building2 className="h-3 w-3" />
                  {activeCollege.college.shortName ?? activeCollege.college.name}
                </Badge>
              )}
            </div>

            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717] sm:text-4xl">
              Assignment Services
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#57534E] sm:text-base">
              Discover assignment help requests from students at your college—handwritten sheets,
              practical files, documentation, slides, and notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {memberships.length > 1 && (
              <Select
                aria-label="Active campus"
                value={activeCollegeId}
                onChange={(event) => {
                  setActiveCollegeId(event.target.value);
                  setPage(1);
                }}
                className="w-auto min-w-[180px]"
              >
                {memberships.map((m) => (
                  <option key={m.collegeId} value={m.collegeId}>
                    {m.college.shortName ?? m.college.name}
                  </option>
                ))}
              </Select>
            )}

            <Link
              href="/my-requests"
              className="inline-flex h-11 items-center rounded-full border border-[#E7E5E0] bg-white px-5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
            >
              My Requests
            </Link>

            <Link
              href="/assignments/create"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-5 text-sm font-semibold text-[#171717] shadow-xs transition-colors hover:bg-[#B9E855]"
            >
              <Plus className="h-4 w-4" />
              Post a Request
            </Link>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <Card padding="md" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search by title, topic, subject, or instructions..."
                aria-label="Search assignment requests"
                className="pl-10"
              />
            </div>

            <div className="flex items-center gap-2">
              <Select
                aria-label="Sort assignment requests"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as AssignmentSortOption);
                  setPage(1);
                }}
                className="sm:w-48"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>

              <Button
                variant={filtersOpen ? "lime" : "secondary"}
                size="md"
                onClick={() => setFiltersOpen((prev) => !prev)}
                className="shrink-0"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden sm:inline">Filters</span>
              </Button>
            </div>
          </div>

          {/* Quick Category Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCategory("");
                setPage(1);
              }}
              className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                category === ""
                  ? "border-[#171717] bg-[#171717] text-white"
                  : "border-[#E7E5E0] bg-[#FAFAF8] text-[#44403C] hover:bg-[#F4F3EF]"
              }`}
            >
              All categories
            </button>
            {ASSIGNMENT_CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => {
                  setCategory((prev) => (prev === cat.value ? "" : cat.value));
                  setPage(1);
                }}
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  category === cat.value
                    ? "border-[#171717] bg-[#C8F36A] text-[#171717]"
                    : "border-[#E7E5E0] bg-white text-[#44403C] hover:bg-[#F4F3EF]"
                }`}
              >
                {cat.shortLabel}
              </button>
            ))}
          </div>

          {/* Expanded Filters */}
          {filtersOpen && (
            <div className="grid gap-3 border-t border-[#F4F3EF] pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="filter-min-budget"
                  className="mb-1 block text-xs font-medium text-[#57534E]"
                >
                  Min budget (₹)
                </label>
                <Input
                  id="filter-min-budget"
                  type="number"
                  min={0}
                  step={10}
                  value={minBudgetRupees}
                  onChange={(event) => {
                    setMinBudgetRupees(event.target.value);
                    setPage(1);
                  }}
                  placeholder="e.g. 100"
                />
              </div>

              <div>
                <label
                  htmlFor="filter-max-budget"
                  className="mb-1 block text-xs font-medium text-[#57534E]"
                >
                  Max budget (₹)
                </label>
                <Input
                  id="filter-max-budget"
                  type="number"
                  min={0}
                  step={10}
                  value={maxBudgetRupees}
                  onChange={(event) => {
                    setMaxBudgetRupees(event.target.value);
                    setPage(1);
                  }}
                  placeholder="e.g. 1000"
                />
              </div>

              <div>
                <label
                  htmlFor="filter-deadline"
                  className="mb-1 block text-xs font-medium text-[#57534E]"
                >
                  Deadline
                </label>
                <Select
                  id="filter-deadline"
                  value={deadlineFilter}
                  onChange={(event) => {
                    setDeadlineFilter(event.target.value as AssignmentDeadlineFilter);
                    setPage(1);
                  }}
                >
                  {DEADLINE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="filter-status"
                  className="mb-1 block text-xs font-medium text-[#57534E]"
                >
                  Request status
                </label>
                <Select
                  id="filter-status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as AssignmentRequestStatus);
                    setPage(1);
                  }}
                >
                  <option value="OPEN">Open requests</option>
                  <option value="AWARDED">Awarded requests</option>
                  <option value="CLOSED">Closed requests</option>
                  <option value="CANCELLED">Cancelled requests</option>
                </Select>
              </div>
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex items-center justify-between border-t border-[#F4F3EF] pt-3 text-xs text-[#57534E]">
              <span>
                Showing {pagination.total} matching{" "}
                {pagination.total === 1 ? "request" : "requests"}
              </span>
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-[#171717] underline underline-offset-4"
              >
                <X className="h-3.5 w-3.5" />
                Reset all filters
              </button>
            </div>
          )}
        </Card>

        {/* Results Area */}
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Card key={idx} padding="md" className="space-y-4">
                <div className="flex gap-2">
                  <Skeleton className="h-6 w-24" />
                  <Skeleton className="h-6 w-16" />
                </div>
                <Skeleton className="h-6 w-4/5" />
                <Skeleton className="h-12 w-full" />
                <div className="flex gap-2 pt-2">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-8 w-32" />
                </div>
              </Card>
            ))}
          </div>
        ) : errorMsg ? (
          <Card tone="coral" padding="lg" className="text-center">
            <h2 className="text-lg font-semibold text-[#171717]">
              Unable to load assignment requests
            </h2>
            <p className="mt-1.5 text-sm text-[#5B1313]">{errorMsg}</p>
            <div className="mt-5 flex justify-center">
              <Button variant="primary" onClick={() => setReloadTick((prev) => prev + 1)}>
                <RefreshCw className="h-4 w-4" />
                Try again
              </Button>
            </div>
          </Card>
        ) : requests.length === 0 ? (
          debouncedSearch ? (
            <EmptyState
              illustration={<SparkSticker className="h-12 w-12" />}
              title={`No requests match "${debouncedSearch}"`}
              description="Try a broader keyword or clear your search query to view all open requests."
              action={
                <Button variant="secondary" onClick={clearAllFilters}>
                  Clear search & filters
                </Button>
              }
            />
          ) : hasActiveFilters ? (
            <EmptyState
              illustration={<SparkSticker className="h-12 w-12" />}
              title="No requests match those filters"
              description="Adjust your category, budget range, deadline window, or status filters."
              action={
                <Button variant="secondary" onClick={clearAllFilters}>
                  Reset filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              illustration={<CampusCardSticker className="h-16 w-16" />}
              title="No open requests on campus yet"
              description="Be the first student at your college to post an assignment or study support request."
              action={
                <Link
                  href="/assignments/create"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-[#b4df56] bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#B9E855]"
                >
                  <Plus className="h-4 w-4" />
                  Post a Request
                </Link>
              }
            />
          )
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {requests.map((item) => (
                <AssignmentCard key={item.id} request={item} />
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-3xl border border-[#E7E5E0] bg-white px-5 py-3.5 sm:flex-row">
                <p className="text-xs text-[#57534E]">
                  Page <strong className="text-[#171717]">{pagination.page}</strong> of{" "}
                  <strong className="text-[#171717]">{pagination.totalPages}</strong> ·{" "}
                  {pagination.total} total requests
                </p>

                <div className="flex items-center gap-2">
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
          </>
        )}
      </div>
    </div>
  );
}
