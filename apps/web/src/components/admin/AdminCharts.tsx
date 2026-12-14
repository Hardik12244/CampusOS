"use client";

import { Card } from "@/components/ui/Card";

export interface DailyCountPoint {
  date: string;
  count: number;
}

export interface JobDistributionPoint {
  status: string;
  count: number;
}

function shortDate(isoDate: string): string {
  return isoDate.slice(5);
}

export function MiniBarChart({
  title,
  subtitle,
  points,
  barColor,
}: {
  title: string;
  subtitle: string;
  points: DailyCountPoint[];
  barColor: string;
}) {
  const maxValue = Math.max(1, ...points.map((p) => p.count));
  const total = points.reduce((sum, p) => sum + p.count, 0);

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#171717]">{title}</h3>
          <p className="text-xs text-[#78716C]">{subtitle}</p>
        </div>
        <span className="rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-2.5 py-0.5 text-xs font-semibold text-[#171717]">
          {total} total
        </span>
      </div>

      <div className="mt-4 flex h-28 items-end gap-1.5">
        {points.map((point) => {
          const heightPct =
            point.count === 0 ? 4 : Math.max(10, Math.round((point.count / maxValue) * 100));
          return (
            <div key={point.date} className="group flex flex-1 flex-col items-center gap-1">
              <div className="relative flex h-24 w-full items-end justify-center">
                <div
                  title={`${point.date}: ${point.count}`}
                  className="w-full max-w-[18px] rounded-t-md border border-[#171717]/15 transition-all"
                  style={{
                    height: `${heightPct}%`,
                    backgroundColor: point.count === 0 ? "#F4F3EF" : barColor,
                  }}
                />
              </div>
              <span className="hidden text-[9px] text-[#78716C] sm:block">
                {shortDate(point.date).slice(3)}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

const STATUS_COLORS: Record<string, string> = {
  AWARDED: "#DCEEFF",
  IN_PROGRESS: "#FFF0A8",
  SUBMITTED: "#E9DFFF",
  REVISION_REQUESTED: "#FED7AA",
  HANDOVER_SCHEDULED: "#BAE6FD",
  AWAITING_MUTUAL_CONFIRMATION: "#FDE68A",
  COMPLETED: "#C8F36A",
  DISPUTED: "#FCA5A5",
  CANCELLED: "#E7E5E0",
};

export function JobStatusDistributionCard({ points }: { points: JobDistributionPoint[] }) {
  const total = Math.max(
    1,
    points.reduce((sum, item) => sum + item.count, 0),
  );

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#171717]">Job Status Distribution</h3>
          <p className="text-xs text-[#78716C]">Live breakdown from PostgreSQL job agreements</p>
        </div>
        <span className="rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-2.5 py-0.5 text-xs font-semibold text-[#171717]">
          {points.reduce((sum, item) => sum + item.count, 0)} jobs
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        {points.length === 0 ? (
          <p className="text-xs text-[#78716C]">No jobs created yet.</p>
        ) : (
          points.map((point) => {
            const pct = Math.round((point.count / total) * 100);
            const color = STATUS_COLORS[point.status] ?? "#E7E5E0";
            return (
              <div key={point.status} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#171717]">
                    {point.status.replaceAll("_", " ")}
                  </span>
                  <span className="text-[#57534E]">
                    {point.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F3EF]">
                  <div
                    className="h-full rounded-full border border-[#171717]/10"
                    style={{ width: `${Math.max(4, pct)}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
