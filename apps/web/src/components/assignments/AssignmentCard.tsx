import { CalendarClock, MessageSquare, Paperclip } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { AssignmentRequestItem } from "@/lib/api";
import {
  CATEGORY_MAP,
  formatInrFromPaise,
  formatLocalDateTime,
  formatRelativeTime,
} from "@/lib/assignments";
import { StatusBadge } from "./StatusBadge";

export function AssignmentCard({ request }: { request: AssignmentRequestItem }) {
  const category = CATEGORY_MAP[request.category];
  const academicParts = [
    request.requester.course,
    request.requester.branch,
    request.requester.graduationYear
      ? `'${String(request.requester.graduationYear).slice(-2)}`
      : null,
  ].filter(Boolean);

  return (
    <Link href={`/assignments/${request.id}`} className="group block h-full">
      <Card
        padding="md"
        className="flex h-full flex-col justify-between transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-[#171717]/35 group-hover:shadow-md"
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={category.tone}>{category.shortLabel}</Badge>
              <StatusBadge status={request.status} />
            </div>
            <span className="text-xs text-[#78716C]">{formatRelativeTime(request.createdAt)}</span>
          </div>

          <h2 className="mt-3.5 line-clamp-2 text-lg font-semibold tracking-tight text-[#171717] group-hover:underline group-hover:underline-offset-4">
            {request.title}
          </h2>

          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#57534E]">
            {request.description}
          </p>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-3 py-1.5">
              <span className="text-sm font-semibold text-[#171717]">
                {formatInrFromPaise(request.budgetPaise)}
              </span>
              {request.isBudgetFlexible && (
                <span className="text-[11px] font-medium text-[#57534E]">· Flexible</span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#44403C]">
              <CalendarClock className="h-3.5 w-3.5 text-[#57534E]" />
              <span>Due {formatLocalDateTime(request.deadline)}</span>
            </div>

            {request.attachmentCount > 0 && (
              <div className="inline-flex items-center gap-1 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-2.5 py-1.5 text-xs font-medium text-[#44403C]">
                <Paperclip className="h-3.5 w-3.5 text-[#57534E]" />
                <span>
                  {request.attachmentCount} {request.attachmentCount === 1 ? "file" : "files"}
                </span>
              </div>
            )}

            {request.proposalCount > 0 && (
              <div className="inline-flex items-center gap-1 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-2.5 py-1.5 text-xs font-medium text-[#44403C]">
                <MessageSquare className="h-3.5 w-3.5 text-[#57534E]" />
                <span>
                  {request.proposalCount} {request.proposalCount === 1 ? "bid" : "bids"}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#F4F3EF] pt-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar
                name={request.requester.fullName}
                imageUrl={request.requester.profileImageUrl}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#171717]">
                  {request.requester.fullName}
                  {request.isOwner && (
                    <span className="ml-1.5 font-normal text-[#78716C]">(You)</span>
                  )}
                </p>
                {academicParts.length > 0 ? (
                  <p className="truncate text-[11px] text-[#78716C]">{academicParts.join(" · ")}</p>
                ) : (
                  <p className="truncate text-[11px] text-[#78716C]">
                    @{request.requester.username}
                  </p>
                )}
              </div>
            </div>

            <span className="shrink-0 text-xs font-medium text-[#171717] opacity-75 group-hover:opacity-100">
              View →
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
}
