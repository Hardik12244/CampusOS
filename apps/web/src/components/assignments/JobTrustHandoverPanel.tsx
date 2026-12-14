"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileEdit,
  Handshake,
  IndianRupee,
  Info,
  MapPin,
  QrCode,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type DirectPaymentMethod,
  type DisputeReasonCategory,
  type JobDisputeSummary,
  type JobItem,
} from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { formatFileSize, formatInrFromPaise } from "@/lib/assignments";
import { LocalDateTime } from "./LocalDateTime";

const DISPUTE_REASONS: Array<{ value: DisputeReasonCategory; label: string }> = [
  { value: "WORK_INCOMPLETE", label: "Maker did not complete the work" },
  { value: "REQUIREMENTS_MISMATCH", label: "Work does not match agreed requirements" },
  { value: "MAKER_NO_SHOW", label: "Maker failed to appear for handover" },
  { value: "CLIENT_NO_SHOW", label: "Client failed to appear for handover" },
  { value: "NON_PAYMENT_AFTER_HANDOVER", label: "Client did not pay after receiving assignment" },
  { value: "NON_HANDOVER", label: "Maker did not hand over assignment" },
  { value: "PAYMENT_DISAGREEMENT", label: "Payment confirmation disagreement" },
  { value: "OTHER", label: "Other issue" },
];

export function JobTrustHandoverPanel({
  job,
  currentUserId,
  onRefreshJob,
}: {
  job: JobItem;
  currentUserId: string;
  onRefreshJob: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const isRequester = job.requesterId === currentUserId;
  const isProvider = job.providerId === currentUserId;

  const [disputes, setDisputes] = useState<JobDisputeSummary[]>([]);
  const [loadingDisputes, setLoadingDisputes] = useState(true);

  // Handover states
  const [readyBusy, setReadyBusy] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<DirectPaymentMethod>(
    job.handoverMethod ?? "UPI",
  );
  const [handoverLocation, setHandoverLocation] = useState(job.handoverLocation ?? "");
  const [handoverScheduledAt, setHandoverScheduledAt] = useState(() =>
    job.handoverScheduledAt
      ? new Date(job.handoverScheduledAt).toISOString().slice(0, 16)
      : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16),
  );
  const [handoverNotes, setHandoverNotes] = useState(job.handoverNotes ?? "");
  const [scheduling, setScheduling] = useState(false);

  // Mutual confirmation states
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmMethod, setConfirmMethod] = useState<DirectPaymentMethod>(
    job.handoverMethod ?? "UPI",
  );
  const [confirmNote, setConfirmNote] = useState("");
  const [confirming, setConfirming] = useState(false);

  // Amendment states
  const [amendOpen, setAmendOpen] = useState(false);
  const [amendPriceInr, setAmendPriceInr] = useState(String(job.agreedPricePaise / 100));
  const [amendDeadline, setAmendDeadline] = useState(
    new Date(job.agreedDeadline).toISOString().slice(0, 16),
  );
  const [amendConditions, setAmendConditions] = useState(job.additionalConditions ?? "");
  const [amendReason, setAmendReason] = useState("");
  const [proposingAmend, setProposingAmend] = useState(false);
  const [respondingAmend, setRespondingAmend] = useState(false);

  // Dispute states
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reasonCategory, setReasonCategory] = useState<DisputeReasonCategory>("WORK_INCOMPLETE");
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeEvidenceNotes, setDisputeEvidenceNotes] = useState("");
  const [disputeFiles, setDisputeFiles] = useState<File[]>([]);
  const [submittingDispute, setSubmittingDispute] = useState(false);

  // Counterparty dispute response states
  const [responseText, setResponseText] = useState("");
  const [responseFiles, setResponseFiles] = useState<File[]>([]);
  const [submittingResponse, setSubmittingResponse] = useState(false);

  const fetchDisputes = useCallback(async () => {
    try {
      const res = await apiRequest<{ disputes: JobDisputeSummary[] }>(
        `/api/disputes/jobs/${encodeURIComponent(job.id)}`,
      );
      setDisputes(res.disputes);
    } catch {
      // ignore initial error
    } finally {
      setLoadingDisputes(false);
    }
  }, [job.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchDisputes();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchDisputes, job.jobStatus]);

  const confirmations = job.handoverConfirmations ?? [];
  const requesterConfirmation = confirmations.find((c) => c.role === "REQUESTER");
  const providerConfirmation = confirmations.find((c) => c.role === "PROVIDER");
  const myConfirmation = confirmations.find((c) => c.userId === currentUserId);
  const activeDispute = disputes.find((d) => d.status === "OPEN" || d.status === "UNDER_REVIEW");
  const pendingAmendment = (job.amendments ?? []).find((a) => a.status === "PENDING");

  const canMarkReady =
    isProvider &&
    (job.jobStatus === "IN_PROGRESS" ||
      job.jobStatus === "REVISION_REQUESTED" ||
      job.jobStatus === "SUBMITTED");

  const canScheduleHandover =
    job.jobStatus === "IN_PROGRESS" ||
    job.jobStatus === "SUBMITTED" ||
    job.jobStatus === "REVISION_REQUESTED" ||
    job.jobStatus === "HANDOVER_SCHEDULED";

  const canConfirmHandover =
    !myConfirmation &&
    !activeDispute &&
    (job.jobStatus === "SUBMITTED" ||
      job.jobStatus === "HANDOVER_SCHEDULED" ||
      job.jobStatus === "AWAITING_MUTUAL_CONFIRMATION");

  const canProposeAmendment =
    !pendingAmendment &&
    !activeDispute &&
    (job.jobStatus === "AWARDED" ||
      job.jobStatus === "IN_PROGRESS" ||
      job.jobStatus === "SUBMITTED" ||
      job.jobStatus === "REVISION_REQUESTED" ||
      job.jobStatus === "HANDOVER_SCHEDULED");

  async function handleMarkReady() {
    setReadyBusy(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/ready-for-handover`, {
        method: "POST",
        body: {},
      });
      await onRefreshJob();
      showToast({
        tone: "success",
        title: "Marked ready for handover",
        description: "Coordinate campus meetup and schedule handover details below.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not mark ready",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setReadyBusy(false);
    }
  }

  async function handleScheduleHandover(e: FormEvent) {
    e.preventDefault();
    setScheduling(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/handover`, {
        method: "POST",
        body: {
          paymentMethod,
          handoverLocation: handoverLocation.trim(),
          handoverScheduledAt: new Date(handoverScheduledAt).toISOString(),
          handoverNotes: handoverNotes.trim() || null,
        },
      });
      setScheduleOpen(false);
      await onRefreshJob();
      showToast({
        tone: "success",
        title: "Handover scheduled",
        description: "Both participants can see the meetup spot and payment method.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not schedule handover",
        description:
          error instanceof ApiClientError
            ? (error.details?.[0]?.message ?? error.message)
            : "Please try again.",
      });
    } finally {
      setScheduling(false);
    }
  }

  async function handleConfirmHandover(e: FormEvent) {
    e.preventDefault();
    setConfirming(true);
    try {
      const res = await apiRequest<{ mutualCompleted: boolean }>(
        `/api/jobs/${encodeURIComponent(job.id)}/confirm-handover`,
        {
          method: "POST",
          body: {
            paymentMethod: confirmMethod,
            agreedAmountPaise: job.agreedPricePaise,
            note: confirmNote.trim() || null,
          },
        },
      );
      setConfirmOpen(false);
      setConfirmNote("");
      await onRefreshJob();
      showToast({
        tone: "success",
        title: res.mutualCompleted ? "Mutual confirmation complete!" : "Your confirmation recorded",
        description: res.mutualCompleted
          ? "Both participants confirmed handover & direct payment. Job is now completed."
          : "Awaiting the other participant to submit their independent confirmation.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Confirmation failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setConfirming(false);
    }
  }

  async function handleProposeAmendment(e: FormEvent) {
    e.preventDefault();
    const numericInr = Number(amendPriceInr);
    if (!Number.isFinite(numericInr) || numericInr < 1) {
      showToast({ tone: "error", title: "Enter a valid price in INR" });
      return;
    }
    setProposingAmend(true);
    try {
      await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/amendments`, {
        method: "POST",
        body: {
          proposedPricePaise: Math.round(numericInr * 100),
          proposedDeadline: new Date(amendDeadline).toISOString(),
          proposedConditions: amendConditions.trim() || null,
          reason: amendReason.trim(),
        },
      });
      setAmendOpen(false);
      setAmendReason("");
      await onRefreshJob();
      showToast({
        tone: "success",
        title: "Amendment proposed",
        description: "Original terms stay active until the other participant approves.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not propose amendment",
        description:
          error instanceof ApiClientError
            ? (error.details?.[0]?.message ?? error.message)
            : "Please try again.",
      });
    } finally {
      setProposingAmend(false);
    }
  }

  async function handleRespondAmendment(amendmentId: string, action: "APPROVE" | "REJECT") {
    setRespondingAmend(true);
    try {
      await apiRequest(
        `/api/jobs/${encodeURIComponent(job.id)}/amendments/${encodeURIComponent(amendmentId)}/respond`,
        {
          method: "POST",
          body: { action },
        },
      );
      await onRefreshJob();
      showToast({
        tone: action === "APPROVE" ? "success" : "info",
        title: action === "APPROVE" ? "Amendment approved" : "Amendment rejected",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Failed to respond to amendment",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setRespondingAmend(false);
    }
  }

  async function handleRaiseDispute(e: FormEvent) {
    e.preventDefault();
    setSubmittingDispute(true);
    try {
      const formData = new FormData();
      formData.append("reasonCategory", reasonCategory);
      formData.append("reason", disputeReason.trim());
      if (disputeEvidenceNotes.trim()) {
        formData.append("evidenceNotes", disputeEvidenceNotes.trim());
      }
      for (const f of disputeFiles) {
        formData.append("evidence", f);
      }

      await apiRequest(`/api/disputes/jobs/${encodeURIComponent(job.id)}`, {
        method: "POST",
        formData,
      });
      setDisputeOpen(false);
      setDisputeReason("");
      setDisputeEvidenceNotes("");
      setDisputeFiles([]);
      await Promise.all([onRefreshJob(), fetchDisputes()]);
      showToast({
        tone: "info",
        title: "Dispute opened",
        description: "The other participant has been notified to respond.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not raise dispute",
        description:
          error instanceof ApiClientError
            ? (error.details?.[0]?.message ?? error.message)
            : "Please try again.",
      });
    } finally {
      setSubmittingDispute(false);
    }
  }

  async function handleRespondDispute(disputeId: string, e: FormEvent) {
    e.preventDefault();
    setSubmittingResponse(true);
    try {
      const formData = new FormData();
      formData.append("response", responseText.trim());
      for (const f of responseFiles) {
        formData.append("evidence", f);
      }
      await apiRequest(`/api/disputes/${encodeURIComponent(disputeId)}/respond`, {
        method: "POST",
        formData,
      });
      setResponseText("");
      setResponseFiles([]);
      await Promise.all([onRefreshJob(), fetchDisputes()]);
      showToast({
        tone: "success",
        title: "Dispute response recorded",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not submit response",
        description:
          error instanceof ApiClientError
            ? (error.details?.[0]?.message ?? error.message)
            : "Please try again.",
      });
    } finally {
      setSubmittingResponse(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Physical Handover & Mutual Confirmation Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Handshake className="h-4 w-4 text-[#171717]" />
              <h2 className="text-lg font-semibold text-[#171717]">
                In-Person Handover &amp; Direct Settlement
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#57534E]">
              Clients inspect physical sheets at handover and pay the Maker directly via UPI or
              cash. The job completes only when <strong>both</strong> participants confirm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canMarkReady && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={readyBusy}
                onClick={() => void handleMarkReady()}
              >
                Mark Ready for Handover
              </Button>
            )}
            {canScheduleHandover && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setScheduleOpen(true)}
              >
                <MapPin className="h-3.5 w-3.5" />
                {job.handoverScheduledAt ? "Reschedule Handover" : "Schedule Handover"}
              </Button>
            )}
            {canConfirmHandover && (
              <Button type="button" variant="lime" size="sm" onClick={() => setConfirmOpen(true)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isRequester
                  ? "Confirm Assignment & Payment Made"
                  : "Confirm Handover & Payment Received"}
              </Button>
            )}
          </div>
        </div>

        {/* Scheduled handover details */}
        {job.handoverScheduledAt && (
          <div className="grid gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase text-[#78716C]">Campus Location</p>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">{job.handoverLocation}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-[#78716C]">Scheduled Time</p>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">
                <LocalDateTime iso={job.handoverScheduledAt} />
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-[#78716C]">Direct Method</p>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">
                {job.handoverMethod ?? "UPI / Cash"} · {formatInrFromPaise(job.agreedPricePaise)}
              </p>
            </div>
          </div>
        )}

        {/* Maker's Optional UPI ID / QR (visible to job participants) */}
        {(job.providerUpi?.upiId || job.providerUpi?.upiQrUrl) && (
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E7E5E0] bg-[#ECFAD0]/45 p-3.5">
            {job.providerUpi.upiQrUrl && (
              <img
                src={job.providerUpi.upiQrUrl}
                alt="Maker UPI QR"
                className="h-20 w-20 rounded-xl border border-[#E7E5E0] bg-white object-contain p-1"
              />
            )}
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2F5200]">
                <QrCode className="h-3.5 w-3.5" />
                Maker&apos;s Direct UPI Details
              </div>
              {job.providerUpi.upiId && (
                <p className="text-sm font-semibold text-[#171717]">{job.providerUpi.upiId}</p>
              )}
              <p className="text-xs text-[#57534E]">
                Direct student-to-student transfer. Inspect work in person before paying.
              </p>
            </div>
          </div>
        )}

        {/* Mutual Confirmation Status */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#E7E5E0] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#171717]">
                Client Confirmation (Requester)
              </span>
              <Badge tone={requesterConfirmation ? "lime" : "neutral"}>
                {requesterConfirmation ? "Confirmed" : "Pending"}
              </Badge>
            </div>
            {requesterConfirmation ? (
              <p className="mt-1.5 text-xs text-[#57534E]">
                Confirmed inspection &amp; {requesterConfirmation.paymentMethod} payment of{" "}
                {formatInrFromPaise(requesterConfirmation.agreedAmountPaise)} on{" "}
                <LocalDateTime iso={requesterConfirmation.handoverConfirmedAt} />.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-[#78716C]">
                Waiting for client to inspect work and confirm direct payment made.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#E7E5E0] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#171717]">
                Maker Confirmation (Provider)
              </span>
              <Badge tone={providerConfirmation ? "lime" : "neutral"}>
                {providerConfirmation ? "Confirmed" : "Pending"}
              </Badge>
            </div>
            {providerConfirmation ? (
              <p className="mt-1.5 text-xs text-[#57534E]">
                Confirmed assignment handover &amp; receiving {providerConfirmation.paymentMethod}{" "}
                payment of {formatInrFromPaise(providerConfirmation.agreedAmountPaise)} on{" "}
                <LocalDateTime iso={providerConfirmation.paymentConfirmedAt} />.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-[#78716C]">
                Waiting for maker to confirm handover and payment received.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7E5E0] bg-[#DCEEFF]/35 p-3 text-xs text-[#171717]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
          <p>
            <strong>Offline payment notice:</strong> Direct UPI and cash payments are self-reported
            by both participants and cannot be independently verified by CampusOS.
          </p>
        </div>
      </Card>

      {/* Agreement Terms & Amendments */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileEdit className="h-4 w-4 text-[#171717]" />
            <h2 className="text-lg font-semibold text-[#171717]">
              Agreement Scope &amp; Amendments
            </h2>
          </div>
          {canProposeAmendment && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setAmendOpen(true)}>
              Propose Amendment
            </Button>
          )}
        </div>

        <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 text-xs space-y-1.5">
          <p className="font-semibold text-[#171717]">Locked Agreement Terms</p>
          <p className="text-[#44403C]">
            Agreed Amount: <strong>{formatInrFromPaise(job.agreedPricePaise)}</strong> · Deadline:{" "}
            <strong>
              <LocalDateTime iso={job.agreedDeadline} />
            </strong>
          </p>
          {job.additionalConditions && (
            <p className="text-[#57534E]">Conditions: {job.additionalConditions}</p>
          )}
          <p className="text-[#78716C]">
            Neither party can unilaterally change terms; amendments require approval from the other
            participant.
          </p>
        </div>

        {pendingAmendment && (
          <div className="rounded-2xl border border-[#F0DC7B] bg-[#FFF8DB] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#5C4800]">
                Pending Amendment Proposed by {pendingAmendment.proposedBy.fullName}
              </span>
              <Badge tone="butter">Awaiting Response</Badge>
            </div>
            <p className="text-sm text-[#171717]">{pendingAmendment.reason}</p>
            <div className="flex flex-wrap gap-3 text-xs text-[#5C4800]">
              {pendingAmendment.proposedPricePaise !== null && (
                <span>
                  Proposed price:{" "}
                  <strong>{formatInrFromPaise(pendingAmendment.proposedPricePaise)}</strong>
                </span>
              )}
              {pendingAmendment.proposedDeadline && (
                <span>
                  Proposed deadline:{" "}
                  <strong>
                    <LocalDateTime iso={pendingAmendment.proposedDeadline} />
                  </strong>
                </span>
              )}
              {pendingAmendment.proposedConditions && (
                <span>Conditions: {pendingAmendment.proposedConditions}</span>
              )}
            </div>
            {pendingAmendment.proposedById !== currentUserId ? (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="lime"
                  size="sm"
                  loading={respondingAmend}
                  onClick={() => void handleRespondAmendment(pendingAmendment.id, "APPROVE")}
                >
                  Approve &amp; Update Agreement
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={respondingAmend}
                  onClick={() => void handleRespondAmendment(pendingAmendment.id, "REJECT")}
                >
                  Reject
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[#5C4800]">
                Waiting for the other participant to review your proposed changes.
              </p>
            )}
          </div>
        )}

        {(job.amendments ?? []).filter((a) => a.status !== "PENDING").length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#78716C]">
              Amendment History
            </p>
            {(job.amendments ?? [])
              .filter((a) => a.status !== "PENDING")
              .map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-[#171717]">{a.reason}</span>
                    {a.proposedPricePaise !== null && (
                      <span className="ml-2 text-[#57534E]">
                        ({formatInrFromPaise(a.proposedPricePaise)})
                      </span>
                    )}
                  </div>
                  <Badge tone={a.status === "APPROVED" ? "lime" : "coral"}>{a.status}</Badge>
                </div>
              ))}
          </div>
        )}
      </Card>

      {/* Disputes & No-Show Protection */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#171717]" />
              <h2 className="text-lg font-semibold text-[#171717]">
                Disputes &amp; No-Show Protection
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#57534E]">
              Report incomplete work, handover no-shows, or payment disagreements with supporting
              evidence.
            </p>
          </div>
          {!activeDispute && job.jobStatus !== "CANCELLED" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDisputeOpen(true)}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Raise Dispute
            </Button>
          )}
        </div>

        {loadingDisputes ? (
          <p className="text-xs text-[#78716C]">Loading dispute records...</p>
        ) : disputes.length === 0 ? (
          <p className="text-xs text-[#78716C]">No disputes have been raised on this job.</p>
        ) : (
          <div className="space-y-4">
            {disputes.map((dsp) => {
              const canRespond =
                dsp.againstUserId === currentUserId &&
                (dsp.status === "OPEN" || dsp.status === "UNDER_REVIEW");

              return (
                <div
                  key={dsp.id}
                  className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          dsp.status === "RESOLVED"
                            ? "lime"
                            : dsp.status === "DISMISSED"
                              ? "neutral"
                              : "coral"
                        }
                      >
                        {dsp.status}
                      </Badge>
                      <Badge tone="neutral">{dsp.reasonCategory.replaceAll("_", " ")}</Badge>
                      {dsp.decision && (
                        <Badge tone="lavender">{dsp.decision.replaceAll("_", " ")}</Badge>
                      )}
                    </div>
                    <span className="text-xs text-[#78716C]">
                      <LocalDateTime iso={dsp.createdAt} />
                    </span>
                  </div>

                  <p className="text-sm text-[#171717]">{dsp.reason}</p>
                  {dsp.evidenceNotes && (
                    <p className="text-xs text-[#57534E]">Evidence notes: {dsp.evidenceNotes}</p>
                  )}

                  {dsp.evidenceAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {dsp.evidenceAttachments.map((att) => (
                        <a
                          key={att.id}
                          href={`${publicEnv.NEXT_PUBLIC_API_URL}${att.downloadUrl}?download=1`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3 py-1 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                        >
                          <Download className="h-3 w-3" />
                          {att.originalFilename} ({formatFileSize(att.sizeBytes)})
                        </a>
                      ))}
                    </div>
                  )}

                  {dsp.respondentResponse && (
                    <div className="rounded-xl border border-[#E7E5E0] bg-white p-3 space-y-1">
                      <p className="text-[11px] font-semibold uppercase text-[#57534E]">
                        Counterparty Response
                      </p>
                      <p className="text-xs text-[#171717]">{dsp.respondentResponse}</p>
                    </div>
                  )}

                  {dsp.resolutionNote && (
                    <div className="rounded-xl border border-[#D9F99D] bg-[#ECFAD0]/55 p-3 space-y-1">
                      <p className="text-[11px] font-semibold uppercase text-[#2F5200]">
                        Administrator Decision
                      </p>
                      <p className="text-xs text-[#171717]">{dsp.resolutionNote}</p>
                    </div>
                  )}

                  {canRespond && (
                    <form
                      onSubmit={(e) => void handleRespondDispute(dsp.id, e)}
                      className="rounded-xl border border-[#E7E5E0] bg-white p-3.5 space-y-3"
                    >
                      <p className="text-xs font-semibold text-[#171717]">
                        Submit your explanation &amp; supporting evidence
                      </p>
                      <Textarea
                        rows={3}
                        value={responseText}
                        onChange={(e) => setResponseText(e.target.value)}
                        placeholder="Share your timeline, screenshots description, or explanation (min 10 characters)..."
                        minLength={10}
                        maxLength={2000}
                        required
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {responseFiles.length > 0
                              ? `${responseFiles.length} file(s) selected`
                              : "Attach evidence (PDF/Image)"}
                          </span>
                          <input
                            type="file"
                            multiple
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => setResponseFiles(Array.from(e.target.files ?? []))}
                          />
                        </label>
                        <Button type="submit" size="sm" loading={submittingResponse}>
                          Submit Response
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Schedule Handover Dialog */}
      <Dialog
        open={scheduleOpen}
        onClose={() => {
          if (!scheduling) setScheduleOpen(false);
        }}
        title="Schedule In-Person Handover"
        description="Agree on a campus meetup spot, handover time, and direct payment method (UPI or Cash)."
      >
        <form onSubmit={(e) => void handleScheduleHandover(e)} className="space-y-4">
          <FormField id="handover-method" label="Direct payment method">
            <Select
              id="handover-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as DirectPaymentMethod)}
            >
              <option value="UPI">Direct UPI transfer at handover</option>
              <option value="CASH">Cash payment at handover</option>
            </Select>
          </FormField>

          <FormField id="handover-location" label="Campus meetup spot">
            <Input
              id="handover-location"
              value={handoverLocation}
              onChange={(e) => setHandoverLocation(e.target.value)}
              placeholder="e.g. BPIT Central Library entrance"
              minLength={3}
              maxLength={200}
              required
            />
          </FormField>

          <FormField id="handover-time" label="Handover date & time">
            <Input
              id="handover-time"
              type="datetime-local"
              value={handoverScheduledAt}
              onChange={(e) => setHandoverScheduledAt(e.target.value)}
              required
            />
          </FormField>

          <FormField id="handover-notes" label="Notes (optional)">
            <Textarea
              id="handover-notes"
              rows={2}
              value={handoverNotes}
              onChange={(e) => setHandoverNotes(e.target.value)}
              placeholder="Bring assignment sheets for inspection..."
              maxLength={1000}
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setScheduleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="lime" loading={scheduling}>
              Save Handover Plan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Confirm Handover & Payment Dialog */}
      <Dialog
        open={confirmOpen}
        onClose={() => {
          if (!confirming) setConfirmOpen(false);
        }}
        title={
          isRequester
            ? "Confirm assignment inspection & payment made"
            : "Confirm handover & payment received"
        }
        description="This confirmation is permanently recorded. Both participants must confirm before the job marks as Completed."
      >
        <form onSubmit={(e) => void handleConfirmHandover(e)} className="space-y-4">
          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 text-xs text-[#44403C] space-y-1">
            <p className="flex items-center gap-1.5 font-semibold text-[#171717]">
              <IndianRupee className="h-3.5 w-3.5" />
              Agreed Contract Amount: {formatInrFromPaise(job.agreedPricePaise)}
            </p>
            <p>
              Offline UPI/cash transfers are direct between students and cannot be verified by
              CampusOS.
            </p>
          </div>

          <FormField id="confirm-method" label="Payment method used">
            <Select
              id="confirm-method"
              value={confirmMethod}
              onChange={(e) => setConfirmMethod(e.target.value as DirectPaymentMethod)}
            >
              <option value="UPI">Direct UPI</option>
              <option value="CASH">Cash</option>
            </Select>
          </FormField>

          <FormField id="confirm-note" label="Confirmation note (optional)">
            <Textarea
              id="confirm-note"
              rows={2}
              value={confirmNote}
              onChange={(e) => setConfirmNote(e.target.value)}
              placeholder={
                isRequester
                  ? "Inspected sheets and transferred agreed amount..."
                  : "Handed over sheets and received full payment..."
              }
              maxLength={600}
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="lime" loading={confirming}>
              Submit Confirmation
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Propose Amendment Dialog */}
      <Dialog
        open={amendOpen}
        onClose={() => {
          if (!proposingAmend) setAmendOpen(false);
        }}
        title="Propose Agreement Amendment"
        description="Changes take effect only after the other participant approves. Full amendment history is preserved."
      >
        <form onSubmit={(e) => void handleProposeAmendment(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="amend-price" label="Proposed agreed price (INR)">
              <Input
                id="amend-price"
                type="number"
                min={1}
                step="1"
                value={amendPriceInr}
                onChange={(e) => setAmendPriceInr(e.target.value)}
              />
            </FormField>
            <FormField id="amend-deadline" label="Proposed deadline">
              <Input
                id="amend-deadline"
                type="datetime-local"
                value={amendDeadline}
                onChange={(e) => setAmendDeadline(e.target.value)}
              />
            </FormField>
          </div>

          <FormField id="amend-conditions" label="Additional conditions">
            <Textarea
              id="amend-conditions"
              rows={2}
              value={amendConditions}
              onChange={(e) => setAmendConditions(e.target.value)}
              maxLength={1500}
            />
          </FormField>

          <FormField id="amend-reason" label="Reason for change">
            <Textarea
              id="amend-reason"
              rows={3}
              value={amendReason}
              onChange={(e) => setAmendReason(e.target.value)}
              placeholder="Explain why both sides discussed adjusting the scope, deadline, or amount..."
              minLength={10}
              maxLength={800}
              required
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAmendOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="lime" loading={proposingAmend}>
              Send Amendment Proposal
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Raise Dispute Dialog */}
      <Dialog
        open={disputeOpen}
        onClose={() => {
          if (!submittingDispute) setDisputeOpen(false);
        }}
        title="Raise a Job Dispute"
        description="Raising a dispute pauses job completion/cancellation while preserving chat history, agreements, and confirmations for review."
      >
        <form onSubmit={(e) => void handleRaiseDispute(e)} className="space-y-4">
          <FormField id="dispute-category" label="Issue category">
            <Select
              id="dispute-category"
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value as DisputeReasonCategory)}
            >
              {DISPUTE_REASONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="dispute-reason" label="Detailed explanation">
            <Textarea
              id="dispute-reason"
              rows={4}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Explain clearly what happened (min 10 characters)..."
              minLength={10}
              maxLength={1500}
              required
            />
          </FormField>

          <FormField id="dispute-evidence-notes" label="Evidence context (optional)">
            <Textarea
              id="dispute-evidence-notes"
              rows={2}
              value={disputeEvidenceNotes}
              onChange={(e) => setDisputeEvidenceNotes(e.target.value)}
              placeholder="Describe screenshots, handover times, or messages..."
              maxLength={2000}
            />
          </FormField>

          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]">
              <Upload className="h-3.5 w-3.5" />
              <span>
                {disputeFiles.length > 0
                  ? `${disputeFiles.length} evidence file(s) attached`
                  : "Attach evidence files (PDF, JPG, PNG, WebP)"}
              </span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => setDisputeFiles(Array.from(e.target.files ?? []))}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDisputeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={submittingDispute}>
              Open Dispute
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
