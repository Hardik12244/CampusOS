"use client";

import { Flag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest } from "@/lib/api";

interface ReportMembershipButtonProps {
  reportedUserId: string;
  collegeId: string;
  collegeName: string;
  studentName: string;
}

export function ReportMembershipButton({
  reportedUserId,
  collegeId,
  collegeName,
  studentName,
}: ReportMembershipButtonProps) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      await apiRequest("/api/colleges/memberships/report", {
        method: "POST",
        body: {
          reportedUserId,
          collegeId,
          reason: reason.trim(),
        },
      });

      setOpen(false);
      setReason("");
      showToast({
        tone: "success",
        title: "Report submitted",
        description: "Campus administrators will review this membership report.",
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg("Could not submit your report right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-xs text-[#78716C] hover:text-[#991B1B]"
      >
        <Flag className="h-3.5 w-3.5" />
        Report incorrect college
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Report incorrect college membership"
        description={`Report if ${studentName} does not belong to ${collegeName} or is misusing campus access.`}
      >
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
            >
              {errorMsg}
            </div>
          )}

          <FormField
            id="membership-report-reason"
            label="Reason"
            helperText="Provide specific context for campus moderators (at least 5 characters)."
          >
            <Textarea
              id="membership-report-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Explain why this college membership appears incorrect or abusive..."
              minLength={5}
              maxLength={500}
              required
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={submitting}>
              Submit report
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
