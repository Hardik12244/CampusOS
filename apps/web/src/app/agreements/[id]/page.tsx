import { ArrowLeft, Building2, FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AgreementSummaryCard } from "@/components/assignments/AgreementSummaryCard";
import { StatusBadge } from "@/components/assignments/StatusBadge";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CATEGORY_MAP, formatInrFromPaise } from "@/lib/assignments";
import { getServerAgreement, getServerAuth } from "@/lib/server-auth";

interface AgreementDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AgreementDetailPage({ params }: AgreementDetailPageProps) {
  const { id } = await params;
  const auth = await getServerAuth();

  if (!auth) {
    redirect(`/login?next=${encodeURIComponent(`/agreements/${id}`)}`);
  }

  const { agreement, unauthorized } = await getServerAgreement(id);
  if (unauthorized) {
    redirect(`/login?next=${encodeURIComponent(`/agreements/${id}`)}`);
  }
  if (!agreement) {
    notFound();
  }

  const category = CATEGORY_MAP[agreement.assignmentRequest.category];

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/assignments/${agreement.assignmentRequest.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#171717]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Assignment Request
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/jobs/${agreement.id}`}
              className="inline-flex h-9 items-center rounded-full bg-[#171717] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2a2a2a]"
            >
              Open Job Workspace
            </Link>
            <Link
              href="/my-bids"
              className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
            >
              All Bids & Agreements
            </Link>
          </div>
        </div>

        <AgreementSummaryCard
          agreement={agreement}
          requestTitle={agreement.assignmentRequest.title}
          viewerRole={agreement.viewerRole}
          showDetailLink={false}
        />

        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
              <FileText className="h-4 w-4 text-[#57534E]" />
              Accepted Proposal Snapshot
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={category.tone}>{category.shortLabel}</Badge>
              <StatusBadge status={agreement.assignmentRequest.status} />
              <Badge tone="sky">
                <Building2 className="h-3 w-3" />
                {agreement.assignmentRequest.college.shortName ??
                  agreement.assignmentRequest.college.name}
              </Badge>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
              <span>
                Initial request budget:{" "}
                {formatInrFromPaise(agreement.assignmentRequest.budgetPaise)}
              </span>
              <span className="font-semibold text-[#171717]">
                Accepted offer: {formatInrFromPaise(agreement.acceptedBid.proposedPricePaise)}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
              {agreement.acceptedBid.message}
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
