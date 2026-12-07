"use client";

import {
  Building2,
  Check,
  ChevronRight,
  GraduationCap,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { apiRequest, type CollegesListResponse, type CollegeSummary } from "@/lib/api";
import { filterAvailableColleges } from "@/lib/colleges";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Skeleton } from "./ui/Skeleton";

interface CollegeSelectorProps {
  selectedCollegeId: string;
  onSelect: (college: CollegeSummary) => void;
  onClear?: () => void;
  label?: string;
}

const DEFAULT_FETCH_LIMIT = 50;
const SEARCH_DEBOUNCE_MS = 250;

export function CollegeSelector({
  selectedCollegeId,
  onSelect,
  onClear,
  label = "Search and select your college",
}: CollegeSelectorProps) {
  const [query, setQuery] = useState("");
  const [colleges, setColleges] = useState<CollegeSummary[]>([]);
  const [selectedCollege, setSelectedCollege] = useState<CollegeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const timer = window.setTimeout(
      async () => {
        setLoading(true);
        setError(null);

        try {
          const params = new URLSearchParams();
          const trimmed = query.trim();
          if (trimmed) {
            params.set("search", trimmed);
          }
          params.set("limit", String(DEFAULT_FETCH_LIMIT));

          const data = await apiRequest<CollegesListResponse>(
            `/api/colleges?${params.toString()}`,
            { signal: controller.signal },
          );

          if (active) {
            setColleges(data.colleges);
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          if (active) {
            setError("Unable to load colleges. Please try again.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      },
      query.trim() ? SEARCH_DEBOUNCE_MS : 0,
    );

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, retryCount]);

  // Keep selectedCollege in sync when selectedCollegeId is pre-populated or cleared externally
  const resolvedSelected =
    selectedCollege && selectedCollege.id === selectedCollegeId
      ? selectedCollege
      : (colleges.find((college) => college.id === selectedCollegeId) ?? null);

  const activeSelectedId = resolvedSelected?.id ?? selectedCollegeId;

  const { availableColleges, onlyMatchesSelected } = useMemo(
    () => filterAvailableColleges(colleges, activeSelectedId),
    [colleges, activeSelectedId],
  );

  function handleSelectCollege(college: CollegeSummary) {
    setSelectedCollege(college);
    onSelect(college);
  }

  function handleChangeSelection() {
    setSelectedCollege(null);
    onClear?.();
    window.requestAnimationFrame(() => {
      document.getElementById("college-search-input")?.focus();
    });
  }

  return (
    <div className="space-y-3">
      <label htmlFor="college-search-input" className="block text-sm font-medium text-[#171717]">
        {label}
      </label>

      {resolvedSelected && (
        <div
          data-testid="selected-college-card"
          className="flex items-start justify-between gap-3 rounded-2xl border border-[#171717] bg-[#ECFAD0] p-3.5 shadow-2xs"
        >
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#171717]/15 bg-white text-xs font-bold text-[#171717]">
              {resolvedSelected.shortName ? (
                resolvedSelected.shortName.slice(0, 5)
              ) : (
                <Building2 className="h-4 w-4 text-[#171717]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-[#2F5200]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Selected college
                </span>
                {resolvedSelected.shortName && (
                  <Badge tone="neutral">{resolvedSelected.shortName}</Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">{resolvedSelected.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#44403C]">
                {(resolvedSelected.city || resolvedSelected.state) && (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {[resolvedSelected.city, resolvedSelected.state].filter(Boolean).join(", ")}
                  </span>
                )}
                {resolvedSelected.university &&
                  resolvedSelected.university !== resolvedSelected.name && (
                    <span className="flex items-center gap-1">
                      <GraduationCap className="h-3 w-3 shrink-0" />
                      {resolvedSelected.university}
                    </span>
                  )}
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleChangeSelection}
            className="shrink-0"
          >
            Change
          </Button>
        </div>
      )}

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#78716C]"
          aria-hidden="true"
        />
        <Input
          id="college-search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by college name, short name (e.g. BPIT, DTU), university, or city..."
          className="pl-10"
        />
      </div>

      <div className="max-h-64 space-y-2 overflow-y-auto pr-1" data-testid="college-results-list">
        {loading ? (
          <div className="space-y-2" role="status" aria-live="polite">
            <p className="text-xs font-medium text-[#57534E]">Loading colleges...</p>
            <Skeleton className="h-18 w-full" />
            <Skeleton className="h-18 w-full" />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] p-4 text-center"
          >
            <p className="text-sm font-medium text-[#7F1D1D]">{error}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : onlyMatchesSelected ? (
          <div className="rounded-2xl border border-[#C8F36A] bg-[#F7FDE8] p-4 text-center text-sm font-medium text-[#2F5200]">
            You&apos;re already part of this campus.
          </div>
        ) : availableColleges.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] p-4 text-center text-sm text-[#57534E]">
            No matching colleges found.
          </div>
        ) : (
          availableColleges.map((college) => (
            <button
              key={college.id}
              type="button"
              onClick={() => handleSelectCollege(college)}
              className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-white p-3.5 text-left transition-all hover:border-[#171717]/40 hover:bg-[#FAFAF8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8F36A]/80"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-xs font-bold text-[#171717] transition-colors group-hover:border-[#171717]/25">
                  {college.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={college.logoUrl}
                      alt={college.name}
                      className="h-full w-full rounded-xl object-cover"
                    />
                  ) : college.shortName ? (
                    college.shortName.slice(0, 5)
                  ) : (
                    <Building2 className="h-4 w-4 text-[#57534E]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#171717]">{college.name}</p>
                    {college.shortName && <Badge tone="neutral">{college.shortName}</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#57534E]">
                    {(college.city || college.state) && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {[college.city, college.state].filter(Boolean).join(", ")}
                      </span>
                    )}
                    {college.university && college.university !== college.name && (
                      <span className="flex items-center gap-1 text-[#78716C]">
                        <GraduationCap className="h-3 w-3 shrink-0" />
                        {college.university}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#E7E5E0] bg-[#FAFAF8] text-[#78716C] transition-colors group-hover:border-[#171717] group-hover:bg-[#C8F36A] group-hover:text-[#171717]">
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
