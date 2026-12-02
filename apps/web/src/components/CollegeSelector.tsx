"use client";

import { Building2, Check, MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest, type CollegeSummary } from "@/lib/api";
import { Badge } from "./ui/Badge";
import { Input } from "./ui/Input";
import { Skeleton } from "./ui/Skeleton";

interface CollegeSelectorProps {
  selectedCollegeId: string;
  onSelect: (college: CollegeSummary) => void;
  label?: string;
}

export function CollegeSelector({
  selectedCollegeId,
  onSelect,
  label = "Search and select your college",
}: CollegeSelectorProps) {
  const [query, setQuery] = useState("");
  const [colleges, setColleges] = useState<CollegeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const search = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
        const data = await apiRequest<{ colleges: CollegeSummary[] }>(`/api/colleges${search}`);
        if (active) {
          setColleges(data.colleges);
        }
      } catch {
        if (active) {
          setError("Could not load colleges right now. Please try again.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="space-y-3">
      <label htmlFor="college-search-input" className="block text-sm font-medium text-[#171717]">
        {label}
      </label>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#78716C]"
          aria-hidden="true"
        />
        <Input
          id="college-search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by college name, short name (e.g. BPIT), or city..."
          className="pl-10"
        />
      </div>

      {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

      <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
        {loading ? (
          <>
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </>
        ) : colleges.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] p-4 text-center text-sm text-[#57534E]">
            No matching colleges found. More campuses are being added soon.
          </div>
        ) : (
          colleges.map((college) => {
            const selected = college.id === selectedCollegeId;
            return (
              <button
                key={college.id}
                type="button"
                onClick={() => onSelect(college)}
                className={`flex w-full cursor-pointer items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                  selected
                    ? "border-[#171717] bg-[#ECFAD0] shadow-2xs"
                    : "border-[#E7E5E0] bg-white hover:border-[#171717]/40 hover:bg-[#FAFAF8]"
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-xs font-bold text-[#171717]">
                    {college.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={college.logoUrl}
                        alt={college.name}
                        className="h-full w-full rounded-xl object-cover"
                      />
                    ) : college.shortName ? (
                      college.shortName.slice(0, 4)
                    ) : (
                      <Building2 className="h-4 w-4 text-[#57534E]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#171717]">{college.name}</p>
                      {college.shortName && <Badge tone="neutral">{college.shortName}</Badge>}
                    </div>
                    {(college.city || college.state) && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-[#57534E]">
                        <MapPin className="h-3 w-3" />
                        {[college.city, college.state].filter(Boolean).join(", ")}
                      </p>
                    )}
                    {college.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#78716C]">
                        {college.description}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    selected
                      ? "border-[#171717] bg-[#171717] text-white"
                      : "border-[#D6D3CD] bg-white"
                  }`}
                >
                  {selected && <Check className="h-3.5 w-3.5" />}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
