"use client";

import { Ban, CheckCircle2, Lock, Pencil, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentRequestItem,
  type AssignmentRequestStatus,
} from "@/lib/api";

export function AssignmentDetailClient({ request }: { request: AssignmentRequestItem }) {
  const router = useRouter();
  const { showToast } = useToast();

  const [status, setStatus] = useState<AssignmentRequestStatus>(request.status);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!request.isOwner) {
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        {status !== "CANCELLED" && (
          <Link
            href={`/assignments/${request.id}/edit`}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Request
          </Link>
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
    </>
  );
}
