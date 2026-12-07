"use client";

import { Ban, CheckCircle2, IndianRupee, Lock, Pencil, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestItem,
  type AssignmentRequestStatus,
} from "@/lib/api";
import { formatInrFromPaise } from "@/lib/assignments";
import { LocalDateTime } from "./LocalDateTime";

export function AssignmentDetailClient({
  request,
  currentUserId,
}: {
  request: AssignmentRequestItem;
  currentUserId?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const isRequestCreator =
    currentUserId && request.requesterId ? request.requesterId === currentUserId : request.isOwner;

  const [status, setStatus] = useState<AssignmentRequestStatus>(request.status);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [budgetInrInput, setBudgetInrInput] = useState(() =>
    String(Math.round(request.budgetPaise / 100)),
  );
  const [budgetFlexible, setBudgetFlexible] = useState(request.isBudgetFlexible);
  const [budgetReason, setBudgetReason] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  if (!isRequestCreator) {
    return null;
  }

  if (status === "AWARDED") {
    return (
      <p className="flex items-center gap-1.5 text-xs font-medium text-[#2F5200]">
        <Lock className="h-3.5 w-3.5" />
        This request is awarded with an active agreement and can no longer be edited or deleted.
      </p>
    );
  }

  async function handleStatusChange(nextStatus: AssignmentRequestStatus) {
    setUpdatingStatus(true);
    try {
      const data = await apiRequest<{ request: AssignmentRequestItem }>(
        `/api/assignment-requests/${encodeURIComponent(request.id)}`,
        {
          method: "PATCH",
          body: { status: nextStatus },
        },
      );
      setStatus(data.request.status);
      showToast({
        tone: "success",
        title: `Request marked as ${data.request.status.toLowerCase()}`,
      });
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not update status",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiRequest(`/api/assignment-requests/${encodeURIComponent(request.id)}`, {
        method: "DELETE",
      });
      setDeleteDialogOpen(false);
      showToast({
        tone: "info",
        title: "Assignment request deleted",
      });
      router.push("/my-requests");
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not delete request",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setDeleting(false);
    }
  }

  function openBudgetDialog() {
    setBudgetInrInput(String(Math.round(request.budgetPaise / 100)));
    setBudgetFlexible(request.isBudgetFlexible);
    setBudgetReason("");
    setBudgetDialogOpen(true);
  }

  async function handleBudgetSave(event: FormEvent) {
    event.preventDefault();
    const numericInr = Number(budgetInrInput.trim());
    const budgetPaise = Math.round(numericInr * 100);
    if (!Number.isFinite(numericInr) || budgetPaise < 100 || budgetPaise > 100_000_000) {
      showToast({
        tone: "error",
        title: "Invalid budget amount",
        description: "Enter an amount between ₹1 and ₹10,00,000.",
      });
      return;
    }

    setSavingBudget(true);
    try {
      await apiRequest<{ request: AssignmentRequestItem }>(
        `/api/assignment-requests/${encodeURIComponent(request.id)}/budget`,
        {
          method: "PATCH",
          body: {
            budgetPaise,
            isBudgetFlexible: budgetFlexible,
            ...(budgetReason.trim() ? { reason: budgetReason.trim() } : {}),
          },
        },
      );
      setBudgetDialogOpen(false);
      showToast({
        tone: "success",
        title: "Budget updated",
        description: "Existing proposals are unchanged and pending bidders were notified.",
      });
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not update budget",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSavingBudget(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        {status !== "CANCELLED" && (
          <>
            <Link
              href={`/assignments/${request.id}/edit`}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Request
            </Link>
            <Button variant="secondary" size="sm" onClick={openBudgetDialog} className="h-10 px-4">
              <IndianRupee className="h-3.5 w-3.5" />
              Edit Budget
            </Button>
          </>
        )}

        {status === "OPEN" && (
          <Button
            variant="secondary"
            size="sm"
            loading={updatingStatus}
            onClick={() => void handleStatusChange("CLOSED")}
            className="h-10 px-4"
          >
            <Lock className="h-3.5 w-3.5" />
            Close Request
          </Button>
        )}

        {status === "CLOSED" && (
          <Button
            variant="lime"
            size="sm"
            loading={updatingStatus}
            onClick={() => void handleStatusChange("OPEN")}
            className="h-10 px-4"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reopen Request
          </Button>
        )}

        {status !== "CANCELLED" && (
          <Button
            variant="secondary"
            size="sm"
            loading={updatingStatus}
            onClick={() => void handleStatusChange("CANCELLED")}
            className="h-10 px-4"
          >
            <Ban className="h-3.5 w-3.5" />
            Cancel
          </Button>
        )}

        <Button
          variant="danger"
          size="sm"
          onClick={() => setDeleteDialogOpen(true)}
          className="h-10 px-4"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Request
        </Button>
      </div>

      {status === "CANCELLED" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-[#7F1D1D]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          This request has been cancelled and can no longer be edited or reopened.
        </p>
      )}

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Delete this assignment request?"
        description="This removes the request from the campus marketplace and deletes its attached reference files."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteDialogOpen(false)}>
            Keep request
          </Button>
          <Button variant="danger" loading={deleting} onClick={() => void handleDelete()}>
            Yes, delete request
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={budgetDialogOpen}
        onClose={() => {
          if (!savingBudget) setBudgetDialogOpen(false);
        }}
        title="Edit Request Budget"
        description="Update your budget based on market proposals. Existing bids stay intact and pending bidders are notified."
      >
        <form onSubmit={(e) => void handleBudgetSave(e)} className="space-y-4">
          <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3 text-xs text-[#57534E] space-y-1">
            <div className="flex items-center justify-between">
              <span>Original budget</span>
              <span className="font-semibold text-[#171717]">
                {formatInrFromPaise(request.originalBudgetPaise)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Current budget</span>
              <span className="font-semibold text-[#171717]">
                {formatInrFromPaise(request.budgetPaise)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="budget-edit-inr" className="text-xs font-medium text-[#171717]">
              New budget (INR ₹)
            </label>
            <Input
              id="budget-edit-inr"
              type="number"
              min={1}
              max={1000000}
              step={1}
              required
              value={budgetInrInput}
              onChange={(event) => setBudgetInrInput(event.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#44403C]">
            <input
              type="checkbox"
              checked={budgetFlexible}
              onChange={(event) => setBudgetFlexible(event.target.checked)}
              className="h-4 w-4 rounded border-[#D6D3CE] text-[#171717]"
            />
            Budget is flexible and open to discussion
          </label>

          <div className="space-y-1.5">
            <label htmlFor="budget-edit-reason" className="text-xs font-medium text-[#171717]">
              Note for your records (optional)
            </label>
            <Input
              id="budget-edit-reason"
              type="text"
              maxLength={250}
              placeholder="e.g. Adjusted after reviewing received proposals"
              value={budgetReason}
              onChange={(event) => setBudgetReason(event.target.value)}
            />
          </div>

          {request.budgetHistory && request.budgetHistory.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                Recent budget changes
              </p>
              <ul className="space-y-1.5 text-xs text-[#44403C]">
                {request.budgetHistory.slice(0, 4).map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2">
                    <span>
                      {formatInrFromPaise(entry.previousBudgetPaise)} →{" "}
                      <strong className="text-[#171717]">
                        {formatInrFromPaise(entry.newBudgetPaise)}
                      </strong>
                      {entry.reason ? ` · ${entry.reason}` : ""}
                    </span>
                    <span className="shrink-0 text-[11px] text-[#78716C]">
                      <LocalDateTime iso={entry.createdAt} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={savingBudget}
              onClick={() => setBudgetDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="lime" loading={savingBudget}>
              Save budget
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
