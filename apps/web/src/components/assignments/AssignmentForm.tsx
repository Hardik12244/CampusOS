"use client";

import { ArrowRight, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AssignmentCategory,
  type AssignmentRequestItem,
} from "@/lib/api";
import {
  ASSIGNMENT_CATEGORIES,
  ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
  toLocalDateTimeInputValue,
  validateAssignmentDescription,
} from "@/lib/assignments";
import { AttachmentUploader } from "./AttachmentUploader";

interface AssignmentFormProps {
  mode: "create" | "edit";
  initialRequest?: AssignmentRequestItem;
}

export function AssignmentForm({ mode, initialRequest }: AssignmentFormProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [title, setTitle] = useState(initialRequest?.title ?? "");
  const [category, setCategory] = useState<AssignmentCategory>(
    initialRequest?.category ?? "HANDWRITTEN_ASSIGNMENTS",
  );
  const [description, setDescription] = useState(initialRequest?.description ?? "");
  const [additionalInstructions, setAdditionalInstructions] = useState(
    initialRequest?.additionalInstructions ?? "",
  );
  const [budgetRupees, setBudgetRupees] = useState(
    initialRequest ? String(Math.round(initialRequest.budgetPaise / 100)) : "",
  );
  const [isBudgetFlexible, setIsBudgetFlexible] = useState(
    initialRequest?.isBudgetFlexible ?? false,
  );
  const [deadlineLocal, setDeadlineLocal] = useState(
    toLocalDateTimeInputValue(initialRequest?.deadline),
  );
  const [minDeadlineLocal] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 60_000).toISOString()),
  );
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [removedAttachmentIds, setRemovedAttachmentIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);

  function toggleRemoveExisting(attachmentId: string) {
    setRemovedAttachmentIds((prev) =>
      prev.includes(attachmentId)
        ? prev.filter((id) => id !== attachmentId)
        : [...prev, attachmentId],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setDescriptionError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 5) {
      setErrorMsg("Title must be at least 5 characters.");
      return;
    }

    const trimmedDescription = description.trim();
    const descValidationError = validateAssignmentDescription(description);
    if (descValidationError) {
      setDescriptionError(descValidationError);
      return;
    }

    const parsedRupees = Number(budgetRupees);
    if (!Number.isFinite(parsedRupees) || parsedRupees < 1) {
      setErrorMsg("Please enter a valid expected budget of at least ₹1.");
      return;
    }

    const budgetPaise = Math.round(parsedRupees * 100);
    const parsedDeadline = new Date(deadlineLocal);
    if (Number.isNaN(parsedDeadline.getTime()) || parsedDeadline.getTime() <= Date.now()) {
      setErrorMsg("Please pick a future deadline date and time.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("title", trimmedTitle);
      formData.append("description", trimmedDescription);
      formData.append("additionalInstructions", additionalInstructions.trim());
      formData.append("category", category);
      formData.append("budgetPaise", String(budgetPaise));
      formData.append("isBudgetFlexible", String(isBudgetFlexible));
      formData.append("deadline", parsedDeadline.toISOString());

      if (mode === "edit" && removedAttachmentIds.length > 0) {
        formData.append("removeAttachmentIds", JSON.stringify(removedAttachmentIds));
      }

      for (const file of pendingFiles) {
        formData.append("attachments", file);
      }

      const endpoint =
        mode === "create"
          ? "/api/assignment-requests"
          : `/api/assignment-requests/${encodeURIComponent(initialRequest!.id)}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const data = await apiRequest<{ request: AssignmentRequestItem }>(endpoint, {
        method,
        formData,
      });

      showToast({
        tone: "success",
        title: mode === "create" ? "Request published" : "Request updated",
        description:
          mode === "create"
            ? "Students from your college can now discover your request."
            : "Your changes have been saved.",
      });

      router.push(`/assignments/${data.request.id}`);
      if (mode === "edit") {
        router.refresh();
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        const descDetail = error.details?.find((detail) => detail.path === "description");
        if (descDetail) {
          setDescriptionError(descDetail.message);
        } else {
          setErrorMsg(error.details?.[0]?.message ?? error.message);
        }
      } else {
        setErrorMsg("Something went wrong while saving your request. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const cancelHref =
    mode === "edit" && initialRequest ? `/assignments/${initialRequest.id}` : "/assignments";

  return (
    <Card padding="lg">
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
          >
            {errorMsg}
          </div>
        )}

        <FormField
          id="assignment-title"
          label="Request title"
          helperText={`${title.trim().length}/120 characters · Make it specific so classmates immediately know what you need.`}
        >
          <Input
            id="assignment-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Handwritten OS Assignment (Unit 1 & 2, 18 A4 sheets)"
            required
            minLength={5}
            maxLength={120}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="assignment-category" label="Service category">
            <Select
              id="assignment-category"
              value={category}
              onChange={(event) => setCategory(event.target.value as AssignmentCategory)}
            >
              {ASSIGNMENT_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="assignment-deadline"
            label="Required deadline"
            helperText="Displayed in each student's local timezone."
          >
            <Input
              id="assignment-deadline"
              type="datetime-local"
              value={deadlineLocal}
              min={minDeadlineLocal}
              onChange={(event) => setDeadlineLocal(event.target.value)}
              required
            />
          </FormField>
        </div>

        <FormField
          id="assignment-description"
          label="Detailed description"
          helperText={`${description.trim().length}/${ASSIGNMENT_DESCRIPTION_MAX_LENGTH} characters · Include page count, formatting guidelines, topics, or submission standards.`}
          error={descriptionError ?? undefined}
        >
          <Textarea
            id="assignment-description"
            value={description}
            hasError={Boolean(descriptionError)}
            aria-invalid={Boolean(descriptionError)}
            onChange={(event) => {
              setDescription(event.target.value);
              if (descriptionError) {
                setDescriptionError(null);
              }
            }}
            placeholder="Explain exactly what needs to be done, preferred handwriting/formatting style, deliverables, and any key chapters or references..."
            maxLength={ASSIGNMENT_DESCRIPTION_MAX_LENGTH}
            className="min-h-[150px]"
          />
        </FormField>

        <FormField
          id="assignment-instructions"
          label="Additional instructions"
          optional
          helperText={`${additionalInstructions.trim().length}/1500 characters`}
        >
          <Textarea
            id="assignment-instructions"
            value={additionalInstructions}
            onChange={(event) => setAdditionalInstructions(event.target.value)}
            placeholder="Any extra preferences like margin spacing, black/blue pen preference, or slide template style..."
            maxLength={1500}
          />
        </FormField>

        <div className="rounded-3xl border border-[#E7E5E0] bg-[#FAFAF8] p-5 space-y-4">
          <FormField
            id="assignment-budget"
            label="Expected budget (INR)"
            helperText="This is your expected budget, not a final locked agreement."
          >
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-sm font-semibold text-[#57534E]">
                ₹
              </span>
              <Input
                id="assignment-budget"
                type="number"
                min={1}
                max={1000000}
                step="1"
                value={budgetRupees}
                onChange={(event) => setBudgetRupees(event.target.value)}
                placeholder="e.g. 400"
                required
                className="pl-9"
              />
            </div>
          </FormField>

          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#171717]">
            <input
              type="checkbox"
              checked={isBudgetFlexible}
              onChange={(event) => setIsBudgetFlexible(event.target.checked)}
              className="h-4 w-4 rounded border-[#D6D3CD] accent-[#171717]"
            />
            <span>My budget is flexible depending on effort and turnaround time</span>
          </label>
        </div>

        <AttachmentUploader
          existingAttachments={initialRequest?.attachments}
          removedAttachmentIds={removedAttachmentIds}
          onToggleRemoveExisting={mode === "edit" ? toggleRemoveExisting : undefined}
          pendingFiles={pendingFiles}
          onPendingFilesChange={setPendingFiles}
        />

        <div className="flex flex-col-reverse gap-3 border-t border-[#F4F3EF] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={cancelHref}
            className="inline-flex h-11 items-center justify-center rounded-full border border-[#E7E5E0] bg-white px-5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
          >
            Cancel
          </Link>

          <Button type="submit" variant="lime" size="lg" loading={submitting}>
            {mode === "create" ? (
              <>
                Publish request
                <ArrowRight className="h-4 w-4" />
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save changes
              </>
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
