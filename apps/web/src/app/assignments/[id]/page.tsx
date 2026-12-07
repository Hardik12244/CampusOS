import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Clock,
  GraduationCap,
  IndianRupee,
  Paperclip,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AgreementSummaryCard } from "@/components/assignments/AgreementSummaryCard";
import { AssignmentDetailClient } from "@/components/assignments/AssignmentDetailClient";
import { AttachmentList } from "@/components/assignments/AttachmentList";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { MakerBiddingWorkspace } from "@/components/assignments/MakerBiddingWorkspace";
import { ReceivedProposalsSection } from "@/components/assignments/ReceivedProposalsSection";
import { StatusBadge } from "@/components/assignments/StatusBadge";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CATEGORY_MAP, formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { getServerAssignmentRequest, getServerAuth } from "@/lib/server-auth";

interface AssignmentDetailPageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export default async function AssignmentDetailPage({ params }: AssignmentDetailPageProps) {
  const { id } = await params;
  const auth = await getServerAuth();

  if (!auth) {
    redirect(`/login?next=${encodeURIComponent(`/assignments/${id}`)}`);
  }

  const { request, unauthorized, forbidden } = await getServerAssignmentRequest(id);
  if (unauthorized) {
    redirect(`/login?next=${encodeURIComponent(`/assignments/${id}`)}`);
  }
  if (forbidden || !request) {
    notFound();
  }

  const isRequestCreator = request.requesterId
    ? auth.user.id === request.requesterId
    : request.isOwner;

  const category = CATEGORY_MAP[request.category];
  const academicParts = [
    request.requester.course,
    request.requester.branch,
    request.requester.graduationYear ? `Class of ${request.requester.graduationYear}` : null,
  ].filter(Boolean);

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/assignments"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#171717]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Marketplace
          </Link>

          {isRequestCreator && (
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#received-bids"
                className="text-xs font-semibold text-[#2F5200] underline underline-offset-4 hover:text-[#171717]"
              >
                View received bids ({request.proposalCount})
              </a>
              <Link
                href="/my-requests"
                className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
              >
                Manage in My Requests
              </Link>
            </div>
          )}
        </div>

        {/* Main Header Card */}
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={category.tone}>{category.label}</Badge>
              <StatusBadge status={request.status} />
              <Badge tone="sky">
                <Building2 className="h-3 w-3" />
                {request.college.shortName ?? request.college.name}
              </Badge>
            </div>
            <span className="text-xs text-[#78716C]">
              Posted {formatRelativeTime(request.createdAt)}
            </span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-[#171717] sm:text-3xl">
            {request.title}
          </h1>

          {/* Key Metadata Tiles */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <IndianRupee className="h-3.5 w-3.5" />
                Expected Budget
              </p>
              <p className="mt-1.5 text-xl font-semibold text-[#171717]">
                {formatInrFromPaise(request.budgetPaise)}
              </p>
              {request.originalBudgetPaise !== request.budgetPaise && (
                <p className="mt-0.5 text-xs font-medium text-[#2F5200]">
                  Originally {formatInrFromPaise(request.originalBudgetPaise)}
                </p>
              )}
              <p className="mt-0.5 text-xs text-[#57534E]">
                {request.isBudgetFlexible
                  ? "Flexible · open to discussion"
                  : "Expected rate · not a final lock"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <CalendarClock className="h-3.5 w-3.5" />
                Required Deadline
              </p>
              <p className="mt-1.5 text-base font-semibold text-[#171717]">
                <LocalDateTime iso={request.deadline} />
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">Shown in your local timezone</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <Clock className="h-3.5 w-3.5" />
                Timeline
              </p>
              <p className="mt-1.5 text-sm font-medium text-[#171717]">
                Created <LocalDateTime iso={request.createdAt} />
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">
                Updated <LocalDateTime iso={request.updatedAt} />
              </p>
            </div>
          </div>

          {isRequestCreator && (
            <div className="border-t border-[#F4F3EF] pt-4">
              <AssignmentDetailClient request={request} currentUserId={auth.user.id} />
            </div>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {request.status === "AWARDED" && request.agreement && (
              <AgreementSummaryCard
                agreement={request.agreement}
                requestTitle={request.title}
                viewerRole={isRequestCreator ? "REQUESTER" : "PROVIDER"}
              />
            )}

            <Card padding="lg" className="space-y-4">
              <h2 className="text-lg font-semibold text-[#171717]">Request Details</h2>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                {request.description}
              </div>

              {request.additionalInstructions && (
                <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                    Additional Instructions
                  </h3>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                    {request.additionalInstructions}
                  </p>
                </div>
              )}
            </Card>

            <Card padding="lg" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
                  <Paperclip className="h-4 w-4 text-[#57534E]" />
                  Reference Files
                </h2>
                <Badge tone="neutral">{request.attachments.length}</Badge>
              </div>
              <AttachmentList requestId={request.id} attachments={request.attachments} />
            </Card>

            {isRequestCreator ? (
              <ReceivedProposalsSection request={request} currentUserId={auth.user.id} />
            ) : (
              <MakerBiddingWorkspace request={request} currentUserId={auth.user.id} />
            )}
          </div>

          <div className="space-y-6 lg:col-span-4">
            <Card padding="lg" className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                <UserCheck className="h-3.5 w-3.5" />
                Posted by
              </div>

              <div className="flex items-center gap-3">
                <Avatar
                  name={request.requester.fullName}
                  imageUrl={request.requester.profileImageUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-[#171717]">
                    {request.requester.fullName}
                  </p>
                  <p className="truncate text-xs text-[#57534E]">@{request.requester.username}</p>
                </div>
              </div>

              {academicParts.length > 0 && (
                <div className="flex items-start gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3 text-xs text-[#44403C]">
                  <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-[#57534E]" />
                  <span>{academicParts.join(" · ")}</span>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3 text-xs text-[#44403C]">
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#57534E]" />
                <span>
                  {request.college.name}
                  {request.college.city ? ` · ${request.college.city}` : ""}
                </span>
              </div>

              <Link
                href={`/profile/${request.requester.username}`}
                className="inline-flex h-10 w-full items-center justify-center rounded-full border border-[#E7E5E0] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
              >
                View student profile
              </Link>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
