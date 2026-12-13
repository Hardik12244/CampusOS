"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  History,
  IndianRupee,
  MessageSquare,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  Star,
  UserCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AttachmentList } from "@/components/assignments/AttachmentList";
import { JobDeliverableUploader } from "@/components/assignments/JobDeliverableUploader";
import { JobStatusBadge } from "@/components/assignments/JobStatusBadge";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentStudentSummary,
  type ConversationItem,
  type JobActivityType,
  type JobDetailsResponse,
  type JobReviewItem,
} from "@/lib/api";
import {
  CATEGORY_MAP,
  formatFileSize,
  formatInrFromPaise,
  formatRelativeTime,
  getJobDeliverableAccessUrl,
} from "@/lib/assignments";

const ACTIVITY_LABELS: Record<JobActivityType, string> = {
  JOB_AWARDED: "Job awarded",
  WORK_STARTED: "Work started",
  DELIVERABLE_SUBMITTED: "Deliverable submitted",
  REVISION_REQUESTED: "Revision requested",
  REVISED_DELIVERABLE_SUBMITTED: "Revised deliverable submitted",
  DELIVERY_APPROVED: "Final delivery approved",
  CANCELLATION_INITIATED: "Cancellation requested",
  CANCELLATION_ACCEPTED: "Cancellation accepted",
  CANCELLATION_REJECTED: "Cancellation declined",
  REVIEW_SUBMITTED: "Review submitted",
  DISPUTE_OPENED: "Dispute opened",
  DISPUTE_RESOLVED: "Dispute resolved",
  PAYMENT_UPDATED: "Payment updated",
};

function ParticipantTile({
  label,
  person,
  isSelf,
}: {
  label: string;
  person: AssignmentStudentSummary;
  isSelf: boolean;
}) {
  const academicParts = [
    person.course,
    person.branch,
    person.graduationYear ? `Class of ${person.graduationYear}` : null,
  ].filter(Boolean);

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={person.fullName} imageUrl={person.profileImageUrl} size="md" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            {label} {isSelf ? "(You)" : ""}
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
        className="shrink-0 rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
      >
        Profile
      </Link>
    </div>
  );
}

export function JobWorkspaceClient({
  initialDetails,
  currentUserId,
}: {
  initialDetails: JobDetailsResponse;
  currentUserId: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [details, setDetails] = useState<JobDetailsResponse>(initialDetails);
  const { job, submissions, cancellationRequests, activities, reviews, myReview } = details;

  const isRequester = job.viewerRole === "REQUESTER";
  const isProvider = job.viewerRole === "PROVIDER";
  const category = CATEGORY_MAP[job.assignmentRequest.category];
  const latestSubmission = submissions[0] ?? null;
  const activeCancellation = cancellationRequests.find((c) => c.status === "PENDING") ?? null;

  const [startDialogOpen, setStartDialogOpen] = useState(false);
  const [startingWork, setStartingWork] = useState(false);

  const [deliveryMessage, setDeliveryMessage] = useState("");
  const [deliveryFiles, setDeliveryFiles] = useState<File[]>([]);
  const [submittingDelivery, setSubmittingDelivery] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionMessage, setRevisionMessage] = useState("");
  const [requestingRevision, setRequestingRevision] = useState(false);

  const [approveOpen, setApproveOpen] = useState(false);
  const [approving, setApproving] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [initiatingCancel, setInitiatingCancel] = useState(false);
  const [respondingCancel, setRespondingCancel] = useState(false);

  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [openingChat, setOpeningChat] = useState(false);

  async function handleOpenJobChat() {
    setOpeningChat(true);
    try {
      const res = await apiRequest<{ conversation: ConversationItem }>(
        `/api/messages/conversations/job/${encodeURIComponent(job.id)}`,
        { method: "POST" },
      );
      router.push(`/messages?conversationId=${encodeURIComponent(res.conversation.id)}`);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not open job chat",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
      setOpeningChat(false);
    }
  }

  async function refreshDetails() {
    const fresh = await apiRequest<JobDetailsResponse>(`/api/jobs/${encodeURIComponent(job.id)}`);
    setDetails(fresh);
    router.refresh();
  }

  async function handleStartWork() {
    setStartingWork(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/start`, {
        method: "POST",
      });
      setStartDialogOpen(false);
      await refreshDetails();
      showToast({
        tone: "success",
        title: "Work started",
        description: "The requester can now see that the assignment is in progress.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not start work",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setStartingWork(false);
    }
  }

  async function handleSubmitDeliverable(event: FormEvent) {
    event.preventDefault();
    setDeliveryError(null);

    const cleanedMessage = deliveryMessage.trim();
    if (cleanedMessage.length < 10) {
      setDeliveryError("Write at least 10 characters describing what you are delivering.");
      return;
    }

    setSubmittingDelivery(true);
    try {
      const formData = new FormData();
      formData.append("message", cleanedMessage);
      for (const file of deliveryFiles) {
        formData.append("attachments", file);
      }

      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/submissions`, {
        method: "POST",
        formData,
      });
      setDeliveryMessage("");
      setDeliveryFiles([]);
      await refreshDetails();
      showToast({
        tone: "success",
        title: "Deliverable submitted",
        description: "The requester can now review and approve your work.",
      });
    } catch (error) {
      setDeliveryError(
        error instanceof ApiClientError
          ? (error.details?.[0]?.message ?? error.message)
          : "Could not submit deliverables right now.",
      );
    } finally {
      setSubmittingDelivery(false);
    }
  }

  async function handleRequestRevision(event: FormEvent) {
    event.preventDefault();
    const cleaned = revisionMessage.trim();
    if (cleaned.length < 10) {
      showToast({
        tone: "error",
        title: "Revision note too short",
        description: "Provide at least 10 characters explaining what needs revision.",
      });
      return;
    }

    setRequestingRevision(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/request-revision`, {
        method: "POST",
        body: { message: cleaned },
      });
      setRevisionOpen(false);
      setRevisionMessage("");
      await refreshDetails();
      showToast({
        tone: "info",
        title: "Revision requested",
        description: "The provider has been updated to submit a revised version.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not request revision",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setRequestingRevision(false);
    }
  }

  async function handleApproveFinal() {
    setApproving(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/approve`, {
        method: "POST",
      });
      setApproveOpen(false);
      await refreshDetails();
      showToast({
        tone: "success",
        title: "Job marked as completed",
        description: "You and your collaborator can now review each other.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not approve delivery",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setApproving(false);
    }
  }

  async function handleInitiateCancellation(event: FormEvent) {
    event.preventDefault();
    const cleaned = cancelReason.trim();
    if (cleaned.length < 10) {
      showToast({
        tone: "error",
        title: "Reason required",
        description: "Explain why cancellation is needed (at least 10 characters).",
      });
      return;
    }

    setInitiatingCancel(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/cancellations`, {
        method: "POST",
        body: { reason: cleaned },
      });
      setCancelOpen(false);
      setCancelReason("");
      await refreshDetails();
      showToast({
        tone: "info",
        title: "Cancellation requested",
        description: "Waiting for the other participant to accept or decline.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not request cancellation",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setInitiatingCancel(false);
    }
  }

  async function handleRespondCancellation(action: "accept" | "reject") {
    if (!activeCancellation) return;
    setRespondingCancel(true);
    try {
      await apiRequest(
        `/api/jobs/${encodeURIComponent(job.id)}/cancellations/${encodeURIComponent(activeCancellation.id)}/${action}`,
        { method: "POST" },
      );
      await refreshDetails();
      showToast({
        tone: action === "accept" ? "info" : "success",
        title: action === "accept" ? "Job cancelled" : "Cancellation declined",
        description:
          action === "accept"
            ? "Mutual cancellation has been confirmed."
            : "The job remains active.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not process decision",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setRespondingCancel(false);
    }
  }

  async function handleSubmitReview(event: FormEvent) {
    event.preventDefault();
    setSubmittingReview(true);
    try {
      await apiRequest<{ review: JobReviewItem }>(
        `/api/jobs/${encodeURIComponent(job.id)}/reviews`,
        {
          method: "POST",
          body: {
            rating,
            comment: reviewComment.trim() || null,
          },
        },
      );
      setReviewComment("");
      await refreshDetails();
      showToast({
        tone: "success",
        title: "Review submitted",
        description: "Your feedback is now visible on their student profile.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not submit review",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/my-jobs"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#171717]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to My Jobs
          </Link>

          <Link
            href={`/assignments/${job.assignmentRequestId}`}
            className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
          >
            View Original Assignment Request
          </Link>
        </div>

        {/* Job Header Card */}
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <JobStatusBadge status={job.jobStatus} />
              <Badge tone={category.tone}>{category.label}</Badge>
              <Badge tone="sky">
                <Building2 className="h-3 w-3" />
                {job.assignmentRequest.college.shortName ?? job.assignmentRequest.college.name}
              </Badge>
              <Badge tone="neutral">
                {isRequester ? "You are the requester" : "You are the provider"}
              </Badge>
              {job.paymentState && job.paymentState !== "NOT_REQUIRED" && (
                <Badge tone={job.paymentState === "DISPUTED" ? "coral" : "lavender"}>
                  Payment: {job.paymentState.replaceAll("_", " ")}
                </Badge>
              )}
            </div>
            <span className="text-xs text-[#78716C]">
              Last activity {formatRelativeTime(job.lastActivityAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#171717] sm:text-3xl">
              {job.assignmentRequest.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/jobs/${job.id}/pay`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#171717] bg-[#C8F36A] px-3.5 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#bce85d]"
              >
                <CreditCard className="h-3.5 w-3.5" />
                {isRequester ? "Pay & Split Status" : "Payment & Payout Status"}
              </Link>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={openingChat}
                onClick={() => void handleOpenJobChat()}
              >
                <MessageSquare className="h-4 w-4" />
                Open Job Chat
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <IndianRupee className="h-3.5 w-3.5" />
                Agreed Price
              </p>
              <p className="mt-1 text-xl font-semibold text-[#171717]">
                {formatInrFromPaise(job.agreedPricePaise)}
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">Confirmed job agreement</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <CalendarClock className="h-3.5 w-3.5" />
                Agreed Deadline
              </p>
              <p className="mt-1 text-base font-semibold text-[#171717]">
                <LocalDateTime iso={job.agreedDeadline} />
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">Locked at bid acceptance</p>
            </div>

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#78716C]">
                <Clock className="h-3.5 w-3.5" />
                Progress Timeline
              </p>
              <p className="mt-1 text-xs font-medium text-[#171717]">
                Awarded <LocalDateTime iso={job.createdAt} />
              </p>
              {job.startedAt && (
                <p className="mt-0.5 text-xs text-[#57534E]">
                  Started <LocalDateTime iso={job.startedAt} />
                </p>
              )}
              {job.completedAt && (
                <p className="mt-0.5 text-xs font-medium text-[#2F5200]">
                  Completed <LocalDateTime iso={job.completedAt} />
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <ParticipantTile label="Requester" person={job.requester} isSelf={isRequester} />
            <ParticipantTile label="Provider" person={job.provider} isSelf={isProvider} />
          </div>
        </Card>

        {/* Active Cancellation Prompt */}
        {activeCancellation && (
          <Card tone="butter" padding="lg" className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#5C4800]">
              <AlertTriangle className="h-4 w-4" />
              Mutual cancellation requested by {activeCancellation.initiatedBy.fullName}
            </div>
            <p className="rounded-2xl border border-[#F0DC7B] bg-white/90 p-3.5 text-sm text-[#171717]">
              {activeCancellation.reason}
            </p>
            {activeCancellation.initiatedById === currentUserId ? (
              <p className="text-xs font-medium text-[#5C4800]">
                Waiting for the other participant to accept or decline this cancellation request.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="danger"
                  size="sm"
                  loading={respondingCancel}
                  onClick={() => void handleRespondCancellation("accept")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Accept Cancellation
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={respondingCancel}
                  onClick={() => void handleRespondCancellation("reject")}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Decline & Continue Job
                </Button>
              </div>
            )}
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {/* Role-Specific Next Action Panel */}
            {job.jobStatus === "AWARDED" && (
              <Card tone="lavender" padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#171717]">
                      {isProvider
                        ? "Ready to begin this assignment?"
                        : "Waiting for provider to start"}
                    </h2>
                    <p className="mt-1 text-sm text-[#44403C]">
                      {isProvider
                        ? "Start work to notify the requester and unlock deliverable submissions."
                        : `${job.provider.fullName} has been awarded this job and hasn't marked work in progress yet.`}
                    </p>
                  </div>
                  {isProvider && (
                    <Button variant="lime" size="lg" onClick={() => setStartDialogOpen(true)}>
                      <Play className="h-4 w-4" />
                      Start Work
                    </Button>
                  )}
                </div>
              </Card>
            )}

            {/* Provider Deliverable Submission / Revision Resubmission */}
            {isProvider &&
              (job.jobStatus === "IN_PROGRESS" || job.jobStatus === "REVISION_REQUESTED") && (
                <Card padding="lg" className="space-y-5">
                  <div>
                    <Badge tone={job.jobStatus === "REVISION_REQUESTED" ? "coral" : "sky"}>
                      {job.jobStatus === "REVISION_REQUESTED"
                        ? "Submit Revised Deliverable"
                        : "Submit Deliverable"}
                    </Badge>
                    <h2 className="mt-2.5 text-xl font-semibold text-[#171717]">
                      {job.jobStatus === "REVISION_REQUESTED"
                        ? `Upload Revision (Version ${submissions.length + 1})`
                        : `Deliver Assignment Work (Version ${submissions.length + 1})`}
                    </h2>
                    <p className="mt-1 text-sm text-[#57534E]">
                      Include clear notes and attach your completed files. Previous submission
                      versions remain preserved.
                    </p>
                  </div>

                  {job.jobStatus === "REVISION_REQUESTED" && latestSubmission?.revisionMessage && (
                    <div className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] p-4 space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#991B1B]">
                        Requester Revision Feedback (on v{latestSubmission.versionNumber})
                      </p>
                      <p className="whitespace-pre-wrap text-sm text-[#7F1D1D]">
                        {latestSubmission.revisionMessage}
                      </p>
                    </div>
                  )}

                  <form
                    onSubmit={(event) => void handleSubmitDeliverable(event)}
                    className="space-y-4"
                  >
                    {deliveryError && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
                      >
                        {deliveryError}
                      </div>
                    )}

                    <FormField
                      id="deliverable-message"
                      label="Delivery notes"
                      helperText={`Summarize what was completed (${deliveryMessage.trim().length}/3000 characters).`}
                    >
                      <Textarea
                        id="deliverable-message"
                        rows={4}
                        value={deliveryMessage}
                        onChange={(event) => setDeliveryMessage(event.target.value)}
                        placeholder="Describe your deliverable files, formatting notes, or sections addressed..."
                        minLength={10}
                        maxLength={3000}
                        required
                      />
                    </FormField>

                    <JobDeliverableUploader
                      files={deliveryFiles}
                      onFilesChange={setDeliveryFiles}
                    />

                    <div className="flex justify-end">
                      <Button type="submit" variant="lime" size="lg" loading={submittingDelivery}>
                        <Send className="h-4 w-4" />
                        {job.jobStatus === "REVISION_REQUESTED"
                          ? "Submit Revised Work"
                          : "Submit Deliverable"}
                      </Button>
                    </div>
                  </form>
                </Card>
              )}

            {/* Requester Review Controls when SUBMITTED */}
            {job.jobStatus === "SUBMITTED" && latestSubmission && (
              <Card tone="butter" padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Badge tone="butter">
                      Delivery Submitted · v{latestSubmission.versionNumber}
                    </Badge>
                    <h2 className="mt-2 text-lg font-semibold text-[#171717]">
                      {isRequester
                        ? "Review deliverable and decide next step"
                        : "Deliverable submitted — awaiting requester review"}
                    </h2>
                    <p className="mt-1 text-sm text-[#5C4800]">
                      {isRequester
                        ? "Download the attached files below, then either approve final work or request specific revisions."
                        : "Your submission has been recorded. The requester can approve it or ask for revisions."}
                    </p>
                  </div>
                </div>

                {isRequester && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button variant="lime" size="md" onClick={() => setApproveOpen(true)}>
                      <CheckCircle2 className="h-4 w-4" />
                      Approve Final Delivery
                    </Button>
                    <Button variant="secondary" size="md" onClick={() => setRevisionOpen(true)}>
                      <RotateCcw className="h-4 w-4" />
                      Request Revisions
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {/* Completed Banner & Mutual Review Section */}
            {job.jobStatus === "COMPLETED" && (
              <Card tone="lime" padding="lg" className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge tone="lime">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Completed
                    </Badge>
                    <h2 className="mt-2 text-xl font-semibold text-[#171717]">
                      Final delivery approved & job completed
                    </h2>
                  </div>
                  {job.completedAt && (
                    <span className="text-xs font-medium text-[#2F5200]">
                      Approved <LocalDateTime iso={job.completedAt} />
                    </span>
                  )}
                </div>

                {!myReview ? (
                  <form
                    onSubmit={(event) => void handleSubmitReview(event)}
                    className="rounded-2xl border border-[#171717]/10 bg-white/95 p-4 space-y-4"
                  >
                    <div>
                      <h3 className="text-base font-semibold text-[#171717]">
                        Review {isRequester ? job.provider.fullName : job.requester.fullName}
                      </h3>
                      <p className="text-xs text-[#57534E]">
                        Rate your experience working together (1 to 5 stars).
                      </p>
                    </div>

                    <div
                      className="flex items-center gap-1.5"
                      role="radiogroup"
                      aria-label="Rating"
                    >
                      {[1, 2, 3, 4, 5].map((starVal) => (
                        <button
                          key={starVal}
                          type="button"
                          onClick={() => setRating(starVal)}
                          aria-label={`${starVal} stars`}
                          className="cursor-pointer rounded-full p-1.5 transition-transform hover:scale-110"
                        >
                          <Star
                            className={`h-6 w-6 ${
                              starVal <= rating ? "fill-[#171717] text-[#171717]" : "text-[#D6D3CD]"
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 text-sm font-semibold text-[#171717]">{rating}/5</span>
                    </div>

                    <FormField id="job-review-comment" label="Written review (optional)">
                      <Textarea
                        id="job-review-comment"
                        rows={3}
                        value={reviewComment}
                        onChange={(event) => setReviewComment(event.target.value)}
                        placeholder="Share feedback on clarity, quality, or timeliness..."
                        maxLength={1500}
                      />
                    </FormField>

                    <div className="flex justify-end">
                      <Button type="submit" variant="primary" loading={submittingReview}>
                        Submit review
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-2xl border border-[#171717]/10 bg-white/95 p-4 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#2F5200]">
                      Your Submitted Review
                    </p>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-4 w-4 ${
                            i < myReview.rating ? "fill-[#171717] text-[#171717]" : "text-[#D6D3CD]"
                          }`}
                        />
                      ))}
                    </div>
                    {myReview.comment && (
                      <p className="text-sm text-[#292524]">{myReview.comment}</p>
                    )}
                  </div>
                )}

                {reviews.filter((r) => r.reviewerId !== currentUserId).length > 0 && (
                  <div className="space-y-2">
                    {reviews
                      .filter((r) => r.reviewerId !== currentUserId)
                      .map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-2xl border border-[#171717]/10 bg-white/95 p-4 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#171717]">
                              Review from {rev.reviewer.fullName}
                            </span>
                            <div className="flex items-center gap-0.5">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Star
                                  key={i}
                                  className={`h-3.5 w-3.5 ${
                                    i < rev.rating
                                      ? "fill-[#171717] text-[#171717]"
                                      : "text-[#D6D3CD]"
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          {rev.comment && <p className="text-sm text-[#292524]">{rev.comment}</p>}
                        </div>
                      ))}
                  </div>
                )}
              </Card>
            )}

            {job.jobStatus === "CANCELLED" && (
              <Card tone="coral" padding="lg" className="space-y-2">
                <h2 className="text-lg font-semibold text-[#7F1D1D]">This job was cancelled</h2>
                <p className="text-sm text-[#7F1D1D]">
                  Mutual cancellation was confirmed{job.cancelledAt ? " " : "."}
                  {job.cancelledAt && <LocalDateTime iso={job.cancelledAt} />}. Cancelled jobs
                  cannot resume or accept deliverables or reviews.
                </p>
              </Card>
            )}

            {/* Deliverable Submission Version History */}
            <Card padding="lg" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-[#171717]">
                  <Paperclip className="h-4 w-4 text-[#57534E]" />
                  Deliverable Submissions History
                </h2>
                <Badge tone="neutral">{submissions.length}</Badge>
              </div>

              {submissions.length === 0 ? (
                <p className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 text-sm text-[#57534E]">
                  No deliverables have been submitted yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {submissions.map((sub, index) => (
                    <div
                      key={sub.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        index === 0
                          ? "border-[#171717]/20 bg-white"
                          : "border-[#E7E5E0] bg-[#FAFAF8]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge tone={index === 0 ? "lime" : "neutral"}>
                            Version {sub.versionNumber}
                          </Badge>
                          <span className="text-xs text-[#57534E]">
                            Submitted by {sub.submittedBy.fullName}
                          </span>
                        </div>
                        <span className="text-xs text-[#78716C]">
                          <LocalDateTime iso={sub.createdAt} />
                        </span>
                      </div>

                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                        {sub.message}
                      </p>

                      {sub.attachments.length > 0 && (
                        <ul className="space-y-2">
                          {sub.attachments.map((att) => (
                            <li
                              key={att.id}
                              className="flex flex-col gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <FileText className="h-4 w-4 shrink-0 text-[#57534E]" />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-[#171717]">
                                    {att.originalFilename}
                                  </p>
                                  <p className="text-xs text-[#78716C]">
                                    {formatFileSize(att.sizeBytes)}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <a
                                  href={getJobDeliverableAccessUrl(job.id, sub.id, att.id, false)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Open
                                </a>
                                <a
                                  href={getJobDeliverableAccessUrl(job.id, sub.id, att.id, true)}
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-3 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                                >
                                  <Download className="h-3 w-3" />
                                  Download
                                </a>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      {sub.revisionMessage && (
                        <div className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7]/70 p-3 text-xs text-[#7F1D1D]">
                          <p className="font-semibold">
                            Revision requested{" "}
                            {sub.revisionRequestedAt
                              ? `on ${new Date(sub.revisionRequestedAt).toLocaleString()}`
                              : ""}
                            :
                          </p>
                          <p className="mt-1 whitespace-pre-wrap">{sub.revisionMessage}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Original Request Brief & Attachments */}
            <Card padding="lg" className="space-y-4">
              <h2 className="text-lg font-semibold text-[#171717]">
                Original Assignment Specification
              </h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                {job.assignmentRequest.description}
              </p>
              {job.assignmentRequest.additionalInstructions && (
                <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                    Additional Instructions
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[#292524]">
                    {job.assignmentRequest.additionalInstructions}
                  </p>
                </div>
              )}
              <div className="border-t border-[#F4F3EF] pt-4">
                <p className="mb-3 text-sm font-semibold text-[#171717]">Original Request Files</p>
                <AttachmentList
                  requestId={job.assignmentRequest.id}
                  attachments={job.assignmentRequest.attachments}
                />
              </div>
            </Card>
          </div>

          {/* Right Column: Activity Timeline + Cancellation Control */}
          <div className="space-y-6 lg:col-span-4">
            <Card padding="lg" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
                  <History className="h-4 w-4 text-[#57534E]" />
                  Job Activity History
                </h2>
                <Badge tone="neutral">{activities.length}</Badge>
              </div>

              <div className="space-y-3">
                {activities.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#171717]">
                        {ACTIVITY_LABELS[act.type]}
                      </span>
                      <span className="text-[11px] text-[#78716C]">
                        {formatRelativeTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 text-[11px] text-[#57534E]">
                      <UserCheck className="h-3 w-3" />
                      {act.actor.fullName}
                    </p>
                    {act.message && (
                      <p className="text-xs leading-relaxed text-[#44403C]">{act.message}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            {job.jobStatus !== "COMPLETED" &&
              job.jobStatus !== "CANCELLED" &&
              !activeCancellation && (
                <Card padding="lg" className="space-y-3">
                  <h2 className="text-base font-semibold text-[#171717]">Need to cancel?</h2>
                  <p className="text-xs leading-relaxed text-[#57534E]">
                    Cancellation requires mutual agreement from{" "}
                    {isRequester ? job.provider.fullName : job.requester.fullName}.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setCancelOpen(true)}
                    className="w-full"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Initiate Cancellation
                  </Button>
                </Card>
              )}
          </div>
        </div>
      </div>

      {/* Confirm Start Work Dialog */}
      <Dialog
        open={startDialogOpen}
        onClose={() => {
          if (!startingWork) setStartDialogOpen(false);
        }}
        title="Start working on this job?"
        description="This transitions the job to In Progress and records your start time."
      >
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            disabled={startingWork}
            onClick={() => setStartDialogOpen(false)}
          >
            Not yet
          </Button>
          <Button variant="lime" loading={startingWork} onClick={() => void handleStartWork()}>
            Confirm Start Work
          </Button>
        </div>
      </Dialog>

      {/* Request Revision Dialog */}
      <Dialog
        open={revisionOpen}
        onClose={() => {
          if (!requestingRevision) setRevisionOpen(false);
        }}
        title="Request revisions"
        description="Describe clearly what changes or improvements are needed in the next submission version."
      >
        <form onSubmit={(event) => void handleRequestRevision(event)} className="space-y-4">
          <FormField id="revision-feedback-input" label="Revision instructions">
            <Textarea
              id="revision-feedback-input"
              rows={4}
              value={revisionMessage}
              onChange={(event) => setRevisionMessage(event.target.value)}
              placeholder="Explain which pages, diagrams, or sections need updates..."
              minLength={10}
              maxLength={2000}
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={requestingRevision}
              onClick={() => setRevisionOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={requestingRevision}>
              Send Revision Request
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Approve Final Delivery Dialog */}
      <Dialog
        open={approveOpen}
        onClose={() => {
          if (!approving) setApproveOpen(false);
        }}
        title="Approve final delivery?"
        description={`Approving marks "${job.assignmentRequest.title}" as Completed, locks submissions, and opens mutual ratings.`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={approving} onClick={() => setApproveOpen(false)}>
            Review again
          </Button>
          <Button variant="lime" loading={approving} onClick={() => void handleApproveFinal()}>
            Approve & Complete Job
          </Button>
        </div>
      </Dialog>

      {/* Initiate Cancellation Dialog */}
      <Dialog
        open={cancelOpen}
        onClose={() => {
          if (!initiatingCancel) setCancelOpen(false);
        }}
        title="Initiate mutual cancellation"
        description="The other participant will review your reason and decide whether to accept or decline."
      >
        <form onSubmit={(event) => void handleInitiateCancellation(event)} className="space-y-4">
          <FormField id="cancel-reason-input" label="Cancellation reason">
            <Textarea
              id="cancel-reason-input"
              rows={4}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Explain why both sides should cancel this assignment job..."
              minLength={10}
              maxLength={1000}
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={initiatingCancel}
              onClick={() => setCancelOpen(false)}
            >
              Keep active
            </Button>
            <Button type="submit" variant="danger" loading={initiatingCancel}>
              Submit Cancellation Request
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
