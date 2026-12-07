"use client";

import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  IndianRupee,
  Lock,
  Pencil,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestItem,
  type MyBidSummaryItem,
} from "@/lib/api";
import { formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";
import { AgreementSummaryCard } from "./AgreementSummaryCard";
import { BidStatusBadge } from "./BidStatusBadge";
import { LocalDateTime } from "./LocalDateTime";

export function ProviderBidSection({
  request,
  currentUserId,
  onBidMutated,
}: {
  request: AssignmentRequestItem;
  currentUserId?: string;
  onBidMutated?: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const isRequestCreator =
    currentUserId && request.requesterId ? request.requesterId === currentUserId : request.isOwner;

  const [myBid, setMyBid] = useState<MyBidSummaryItem | null>(request.myBid ?? null);
  const [priceRupees, setPriceRupees] = useState(
    myBid && myBid.status === "PENDING"
      ? String(Math.round(myBid.proposedPricePaise / 100))
      : String(Math.round(request.budgetPaise / 100)),
  );
  const [message, setMessage] = useState(myBid && myBid.status === "PENDING" ? myBid.message : "");

  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (isRequestCreator) {
    return null;
  }

  function validateProposalInputs(): { proposedPricePaise: number; cleanedMessage: string } | null {
    const parsedRupees = Number(priceRupees);
    if (!Number.isFinite(parsedRupees) || parsedRupees < 1) {
      setFormError("Enter a valid proposed price of at least ₹1.");
      return null;
    }
    const proposedPricePaise = Math.round(parsedRupees * 100);
    if (proposedPricePaise > 100_000_000) {
      setFormError("Proposed price cannot exceed ₹10,00,000.");
      return null;
    }

    const cleanedMessage = message.trim();
    if (cleanedMessage.length < 10) {
      setFormError("Write at least 10 characters explaining how you can help.");
      return null;
    }
    if (cleanedMessage.length > 2000) {
      setFormError("Proposal message must be at most 2000 characters.");
      return null;
    }

    return { proposedPricePaise, cleanedMessage };
  }

  async function handleSubmitNewBid(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const validated = validateProposalInputs();
    if (!validated) return;

    setSubmitting(true);
    try {
      const data = await apiRequest<{ bid: MyBidSummaryItem }>(
        `/api/assignment-requests/${encodeURIComponent(request.id)}/bids`,
        {
          method: "POST",
          body: {
            proposedPricePaise: validated.proposedPricePaise,
            message: validated.cleanedMessage,
          },
        },
      );
      setMyBid(data.bid);
      setPriceRupees(String(Math.round(data.bid.proposedPricePaise / 100)));
      setMessage(data.bid.message);
      showToast({
        tone: "success",
        title: "Proposal submitted",
        description: "The requester can now review and compare your bid.",
      });
      onBidMutated?.();
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof ApiClientError
          ? (error.details?.[0]?.message ?? error.message)
          : "Could not submit your proposal right now.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateBid(event: FormEvent) {
    event.preventDefault();
    if (!myBid) return;
    setFormError(null);

    const validated = validateProposalInputs();
    if (!validated) return;

    setSubmitting(true);
    try {
      const data = await apiRequest<{ bid: MyBidSummaryItem }>(
        `/api/bids/${encodeURIComponent(myBid.id)}`,
        {
          method: "PATCH",
          body: {
            proposedPricePaise: validated.proposedPricePaise,
            message: validated.cleanedMessage,
          },
        },
      );
      setMyBid(data.bid);
      setEditing(false);
      showToast({
        tone: "success",
        title: "Proposal updated",
      });
      onBidMutated?.();
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof ApiClientError
          ? (error.details?.[0]?.message ?? error.message)
          : "Could not update your proposal right now.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdrawBid() {
    if (!myBid) return;
    setWithdrawing(true);
    setFormError(null);

    try {
      const data = await apiRequest<{ bid: MyBidSummaryItem }>(
        `/api/bids/${encodeURIComponent(myBid.id)}/withdraw`,
        { method: "POST" },
      );
      setMyBid(data.bid);
      setEditing(false);
      setWithdrawOpen(false);
      setMessage("");
      setPriceRupees(String(Math.round(request.budgetPaise / 100)));
      showToast({
        tone: "info",
        title: "Proposal withdrawn",
        description: "Your withdrawn bid is kept in your bid history.",
      });
      onBidMutated?.();
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not withdraw bid",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setWithdrawing(false);
    }
  }

  // Case 1: Request awarded to the current student -> show agreement directly
  if (request.status === "AWARDED" && request.isSelectedProvider && request.agreement) {
    return (
      <div className="space-y-4">
        <Card tone="butter" padding="md">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#171717]">
            <CheckCircle2 className="h-4 w-4 text-[#2F5200]" />
            Your proposal was selected! Here is your active job agreement.
          </div>
        </Card>
        <AgreementSummaryCard
          agreement={request.agreement}
          requestTitle={request.title}
          viewerRole="PROVIDER"
        />
      </div>
    );
  }

  // Case 2: Request awarded to another provider or closed/cancelled
  if (request.status !== "OPEN") {
    return (
      <Card padding="lg" className="space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#57534E]" />
          <h2 className="text-lg font-semibold text-[#171717]">
            {request.status === "AWARDED"
              ? "Provider selected for this request"
              : `This request is ${request.status.toLowerCase()}`}
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-[#57534E]">
          {request.status === "AWARDED"
            ? "The requester has accepted a proposal and locked a job agreement. New bids are closed."
            : "This request is no longer accepting proposals."}
        </p>

        {myBid && (
          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Your Submitted Bid
              </span>
              <BidStatusBadge status={myBid.status} />
            </div>
            <p className="text-base font-semibold text-[#171717]">
              {formatInrFromPaise(myBid.proposedPricePaise)}
            </p>
            <p className="whitespace-pre-wrap text-sm text-[#44403C]">{myBid.message}</p>
          </div>
        )}
      </Card>
    );
  }

  // Case 3: Request is OPEN and provider has a PENDING bid (view or edit/withdraw)
  if (myBid && myBid.status === "PENDING") {
    return (
      <>
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="lavender">Your Proposal</Badge>
                <BidStatusBadge status={myBid.status} />
              </div>
              <h2 className="mt-2 text-lg font-semibold text-[#171717]">
                You have an active bid on this request
              </h2>
              <p className="mt-0.5 text-xs text-[#78716C]">
                Submitted {formatRelativeTime(myBid.createdAt)}
              </p>
            </div>

            {!editing && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit bid
                </Button>
                <Button variant="danger" size="sm" onClick={() => setWithdrawOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Withdraw
                </Button>
              </div>
            )}
          </div>

          {!editing ? (
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#57534E]">Your proposed price</span>
                <span className="text-lg font-semibold text-[#171717]">
                  {formatInrFromPaise(myBid.proposedPricePaise)}
                </span>
              </div>
              <div className="border-t border-[#E7E5E0] pt-3">
                <p className="text-xs font-medium text-[#57534E]">Your proposal message</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#292524]">
                  {myBid.message}
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void handleUpdateBid(event)} className="space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
                >
                  {formError}
                </div>
              )}

              <FormField
                id="edit-bid-price"
                label="Proposed price (INR)"
                helperText={`Requester's expected budget: ${formatInrFromPaise(request.budgetPaise)}`}
              >
                <Input
                  id="edit-bid-price"
                  type="number"
                  min={1}
                  step="1"
                  value={priceRupees}
                  onChange={(event) => setPriceRupees(event.target.value)}
                  required
                />
              </FormField>

              <FormField
                id="edit-bid-message"
                label="Proposal message"
                helperText={`${message.trim().length}/2000 characters`}
              >
                <Textarea
                  id="edit-bid-message"
                  rows={4}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  minLength={10}
                  maxLength={2000}
                  required
                />
              </FormField>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditing(false);
                    setFormError(null);
                    setPriceRupees(String(Math.round(myBid.proposedPricePaise / 100)));
                    setMessage(myBid.message);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </Button>
                <Button type="submit" variant="lime" size="sm" loading={submitting}>
                  Save changes
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>
          )}
        </Card>

        <Dialog
          open={withdrawOpen}
          onClose={() => setWithdrawOpen(false)}
          title="Withdraw your proposal?"
          description="Your proposal will move out of active proposals for this request. You can submit a new proposal later if the request is still open."
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setWithdrawOpen(false)}>
              Keep proposal
            </Button>
            <Button variant="danger" loading={withdrawing} onClick={() => void handleWithdrawBid()}>
              Confirm withdraw
            </Button>
          </div>
        </Dialog>
      </>
    );
  }

  // Case 4: Request is OPEN and provider's bid was REJECTED
  if (myBid && myBid.status === "REJECTED") {
    return (
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#171717]">Your Proposal Status</h2>
          <BidStatusBadge status="REJECTED" />
        </div>
        <p className="text-sm text-[#57534E]">
          The requester declined your proposal of{" "}
          <span className="font-semibold text-[#171717]">
            {formatInrFromPaise(myBid.proposedPricePaise)}
          </span>{" "}
          on this request.
        </p>
      </Card>
    );
  }

  // Case 5: Request is OPEN and provider can submit a new bid (never bid OR previously withdrew)
  return (
    <Card padding="lg" className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="lime">
            <Send className="h-3 w-3" />
            Submit Proposal
          </Badge>
          {myBid?.status === "WITHDRAWN" && <BidStatusBadge status="WITHDRAWN" />}
        </div>
        <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-[#171717]">
          Offer to help with this request
        </h2>
        <p className="mt-1 text-sm text-[#57534E]">
          {myBid?.status === "WITHDRAWN"
            ? "You previously withdrew your bid. Submit a fresh proposal below if you would like to apply again."
            : "Propose your price in INR and explain why you are well suited to complete this work."}
        </p>
      </div>

      {/* Request Summary Strip for Bidding Context */}
      <div className="grid gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            Request
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs font-semibold text-[#171717]">
            {request.title}
          </p>
        </div>
        <div>
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            <IndianRupee className="h-3 w-3" />
            Expected Budget
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#171717]">
            {formatInrFromPaise(request.budgetPaise)}
            {request.isBudgetFlexible ? " · Flexible" : ""}
          </p>
        </div>
        <div>
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            <CalendarClock className="h-3 w-3" />
            Required Deadline
          </p>
          <p className="mt-0.5 text-xs font-semibold text-[#171717]">
            <LocalDateTime iso={request.deadline} />
          </p>
        </div>
      </div>

      <form onSubmit={(event) => void handleSubmitNewBid(event)} className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
          >
            {formError}
          </div>
        )}

        <FormField
          id="bid-proposed-price"
          label="Your proposed price (INR)"
          helperText={`Requester expects around ${formatInrFromPaise(request.budgetPaise)}.`}
        >
          <Input
            id="bid-proposed-price"
            type="number"
            min={1}
            step="1"
            value={priceRupees}
            onChange={(event) => setPriceRupees(event.target.value)}
            placeholder="e.g. 450"
            required
          />
        </FormField>

        <FormField
          id="bid-proposal-message"
          label="Proposal message"
          helperText={`Introduce your relevant coursework, neatness, or turnaround timeline (${message.trim().length}/2000 characters).`}
        >
          <Textarea
            id="bid-proposal-message"
            rows={4}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Explain why you're a strong fit, what tools/materials you have, and how quickly you can complete the work..."
            minLength={10}
            maxLength={2000}
            required
          />
        </FormField>

        <div className="flex justify-end">
          <Button type="submit" variant="lime" size="lg" loading={submitting}>
            Submit proposal
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </Card>
  );
}
