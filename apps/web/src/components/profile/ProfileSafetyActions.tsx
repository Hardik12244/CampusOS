"use client";

import { Ban, Flag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest } from "@/lib/api";

export function ProfileSafetyActions({
  targetUserId,
  targetUsername,
  targetName,
  initialBlocked,
}: {
  targetUserId: string;
  targetUsername: string;
  targetName: string;
  initialBlocked: boolean;
}) {
  const { showToast } = useToast();
  const [blocked, setBlocked] = useState(initialBlocked);
  const [blocking, setBlocking] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);

  async function handleToggleBlock() {
    setBlocking(true);
    try {
      if (blocked) {
        await apiRequest(`/api/profiles/${encodeURIComponent(targetUsername)}/block`, {
          method: "DELETE",
        });
        setBlocked(false);
        showToast({ tone: "info", title: `Unblocked ${targetName}` });
      } else {
        await apiRequest(`/api/profiles/${encodeURIComponent(targetUsername)}/block`, {
          method: "POST",
          body: {},
        });
        setBlocked(true);
        showToast({
          tone: "info",
          title: `Blocked ${targetName}`,
          description: "Direct chats and bids between you and this student are now disabled.",
        });
      }
    } catch (error) {
      showToast({
        tone: "error",
        title: "Action failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setBlocking(false);
    }
  }

  async function handleSubmitReport(e: FormEvent) {
    e.preventDefault();
    if (reportReason.trim().length < 10) return;
    setReporting(true);
    try {
      await apiRequest("/api/reports", {
        method: "POST",
        body: {
          targetType: "USER",
          targetId: targetUserId,
          reason: reportReason.trim(),
        },
      });
      setReportOpen(false);
      setReportReason("");
      showToast({
        tone: "success",
        title: "Report submitted",
        description: "Platform administrators will review this account report.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not submit report",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setReporting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={blocked ? "danger" : "secondary"}
        size="sm"
        loading={blocking}
        onClick={() => void handleToggleBlock()}
      >
        <Ban className="h-3.5 w-3.5" />
        {blocked ? "Unblock" : "Block"}
      </Button>

      <Button type="button" variant="secondary" size="sm" onClick={() => setReportOpen(true)}>
        <Flag className="h-3.5 w-3.5" />
        Report User
      </Button>

      <Dialog
        open={reportOpen}
        onClose={() => {
          if (!reporting) setReportOpen(false);
        }}
        title={`Report ${targetName}`}
        description="Submit a moderation report for administrator review. Abuse, harassment, or fraud reports are audited."
      >
        <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-4">
          <FormField id="report-user-reason" label="Reason">
            <Textarea
              id="report-user-reason"
              rows={4}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain the issue with clear details (at least 10 characters)..."
              minLength={10}
              maxLength={600}
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={reporting}>
              Submit Report
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
