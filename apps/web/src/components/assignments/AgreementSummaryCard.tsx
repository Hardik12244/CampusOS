import { ArrowRight, CalendarClock, CheckCircle2, FileCheck2, IndianRupee } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { AssignmentStudentSummary, JobAgreementStatus } from "@/lib/api";
import { AGREEMENT_STATUS_META, formatInrFromPaise } from "@/lib/assignments";
import { LocalDateTime } from "./LocalDateTime";

export interface AgreementSummaryProps {
  agreement: {
    id: string;
    assignmentRequestId: string;
    agreedPricePaise: number;
    agreedDeadline: string;
    status: JobAgreementStatus;
    createdAt: string;
    requester: AssignmentStudentSummary;
    provider: AssignmentStudentSummary;
  };
  requestTitle?: string;
  viewerRole?: "REQUESTER" | "PROVIDER";
  showDetailLink?: boolean;
}

function ParticipantMiniCard({
  label,
  person,
}: {
  label: string;
  person: AssignmentStudentSummary;
}) {
  const academicParts = [
    person.course,
    person.branch,
    person.graduationYear ? `Class of ${person.graduationYear}` : null,
  ].filter(Boolean);

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#171717]/10 bg-white/95 p-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={person.fullName} imageUrl={person.profileImageUrl} size="md" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
            {label}
          </p>
          <p className="truncate text-sm font-semibold text-[#171717]">{person.fullName}</p>
          <p className="truncate text-xs text-[#57534E]">
            @{person.username}
            {academicParts.length > 0 ? ` · ${academicParts.join(" · ")}` : ""}
          </p>
        </div>
      </div>

      <Link
        href={`/profile/${person.username}`}
        className="shrink-0 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
      >
        Profile
      </Link>
    </div>
  );
}

export function AgreementSummaryCard({
  agreement,
  requestTitle,
  viewerRole,
  showDetailLink = true,
}: AgreementSummaryProps) {
  const statusMeta = AGREEMENT_STATUS_META[agreement.status];

  return (
    <Card tone="lime" padding="lg" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusMeta.tone}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {statusMeta.label}
            </Badge>
            {viewerRole && (
              <Badge tone="neutral">
                {viewerRole === "REQUESTER" ? "You are the requester" : "You are the provider"}
              </Badge>
            )}
          </div>
          <h2 className="mt-2.5 flex items-center gap-2 text-xl font-semibold tracking-tight text-[#171717]">
            <FileCheck2 className="h-5 w-5 text-[#2F5200]" />
            Confirmed Job Agreement
          </h2>
          {requestTitle && (
            <p className="mt-1 text-sm font-medium text-[#2F5200]">
              For: <span className="text-[#171717]">{requestTitle}</span>
            </p>
          )}
        </div>

        <span className="text-xs text-[#2F5200]">
          Created <LocalDateTime iso={agreement.createdAt} />
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#171717]/10 bg-white/95 p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#57534E]">
            <IndianRupee className="h-3.5 w-3.5" />
            Agreed Price
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-[#171717]">
            {formatInrFromPaise(agreement.agreedPricePaise)}
          </p>
          <p className="mt-0.5 text-xs text-[#57534E]">Locked from accepted proposal</p>
        </div>

        <div className="rounded-2xl border border-[#171717]/10 bg-white/95 p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#57534E]">
            <CalendarClock className="h-3.5 w-3.5" />
            Agreed Deadline
          </p>
          <p className="mt-1 text-base font-semibold text-[#171717]">
            <LocalDateTime iso={agreement.agreedDeadline} />
          </p>
          <p className="mt-0.5 text-xs text-[#57534E]">Confirmed at provider selection</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <ParticipantMiniCard label="Requester" person={agreement.requester} />
        <ParticipantMiniCard label="Selected Provider" person={agreement.provider} />
      </div>

      {showDetailLink && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#171717]/10 pt-3">
          <p className="text-xs text-[#2F5200]">
            Both requester and selected provider manage work delivery inside the Job Workspace.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/agreements/${agreement.id}`}
              className="inline-flex h-9 items-center rounded-full border border-[#171717]/15 bg-white px-3.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
            >
              Agreement record
            </Link>
            <Link
              href={`/jobs/${agreement.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#171717] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2a2a2a]"
            >
              Open Job Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </Card>
  );
}
