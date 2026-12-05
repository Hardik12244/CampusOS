"use client";

import { FileText, Image as ImageIcon, Paperclip, RotateCcw, Trash2, Upload } from "lucide-react";
import { useRef, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { AssignmentAttachmentItem } from "@/lib/api";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  formatFileSize,
} from "@/lib/assignments";

interface AttachmentUploaderProps {
  existingAttachments?: AssignmentAttachmentItem[];
  removedAttachmentIds?: string[];
  onToggleRemoveExisting?: (attachmentId: string) => void;
  pendingFiles: File[];
  onPendingFilesChange: (files: File[]) => void;
}

export function AttachmentUploader({
  existingAttachments = [],
  removedAttachmentIds = [],
  onToggleRemoveExisting,
  pendingFiles,
  onPendingFilesChange,
}: AttachmentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const removedSet = new Set(removedAttachmentIds);
  const activeExistingCount = existingAttachments.filter((att) => !removedSet.has(att.id)).length;
  const totalSelectedCount = activeExistingCount + pendingFiles.length;

  function handleSelectFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;

    const validNext: File[] = [];
    for (const file of picked) {
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type)) {
        showToast({
          tone: "error",
          title: `Unsupported file: ${file.name}`,
          description: "Only PDF, JPEG, PNG, and WebP files are allowed.",
        });
        continue;
      }

      if (file.size === 0 || file.size > MAX_ATTACHMENT_BYTES) {
        showToast({
          tone: "error",
          title: `File too large: ${file.name}`,
          description: "Each attachment must be between 1 byte and 5 MB.",
        });
        continue;
      }

      validNext.push(file);
    }

    const availableSlots = Math.max(
      0,
      MAX_ATTACHMENT_COUNT - activeExistingCount - pendingFiles.length,
    );
    if (validNext.length > availableSlots) {
      showToast({
        tone: "error",
        title: "Attachment limit reached",
        description: `You can attach up to ${MAX_ATTACHMENT_COUNT} files per request.`,
      });
    }

    const toAdd = validNext.slice(0, availableSlots);
    if (toAdd.length > 0) {
      onPendingFilesChange([...pendingFiles, ...toAdd]);
    }
  }

  function removePending(index: number) {
    onPendingFilesChange(pendingFiles.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-[#171717]">
            Reference files <span className="font-normal text-[#78716C]">(Optional)</span>
          </p>
          <p className="text-xs text-[#78716C]">
            PDF, JPEG, PNG, or WebP · max 5 MB per file · up to {MAX_ATTACHMENT_COUNT} files
          </p>
        </div>
        <span className="text-xs font-medium text-[#57534E]">
          {totalSelectedCount}/{MAX_ATTACHMENT_COUNT} attached
        </span>
      </div>

      <div className="rounded-3xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] p-5 text-center">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png,image/webp"
          onChange={handleSelectFiles}
          className="sr-only"
          aria-label="Attach reference files"
        />
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-[#E7E5E0] bg-white text-[#171717]">
          <Upload className="h-4 w-4" />
        </div>
        <p className="mt-2.5 text-sm font-medium text-[#171717]">
          Attach question sheets, rubrics, or sample photos
        </p>
        <p className="mt-1 text-xs text-[#78716C]">
          Only students from your college can view or download attached files.
        </p>
        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={totalSelectedCount >= MAX_ATTACHMENT_COUNT}
            onClick={() => inputRef.current?.click()}
          >
            <Paperclip className="h-3.5 w-3.5" />
            Choose files
          </Button>
        </div>
      </div>

      {existingAttachments.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
            Existing attachments
          </p>
          {existingAttachments.map((att) => {
            const markedForRemoval = removedSet.has(att.id);
            const isPdf = att.mimeType === "application/pdf";
            return (
              <div
                key={att.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                  markedForRemoval
                    ? "border-[#FECACA] bg-[#FFF5F5] opacity-70"
                    : "border-[#E7E5E0] bg-white"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {isPdf ? (
                    <FileText className="h-4 w-4 shrink-0 text-[#991B1B]" />
                  ) : (
                    <ImageIcon className="h-4 w-4 shrink-0 text-[#17406B]" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-medium ${
                        markedForRemoval ? "line-through text-[#7F1D1D]" : "text-[#171717]"
                      }`}
                    >
                      {att.originalFilename}
                    </p>
                    <p className="text-xs text-[#78716C]">{formatFileSize(att.sizeBytes)}</p>
                  </div>
                </div>

                {onToggleRemoveExisting && (
                  <Button
                    type="button"
                    variant={markedForRemoval ? "secondary" : "danger"}
                    size="sm"
                    onClick={() => onToggleRemoveExisting(att.id)}
                  >
                    {markedForRemoval ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Keep
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </>
                    )}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingFiles.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
            Ready to upload
          </p>
          {pendingFiles.map((file, index) => {
            const isPdf = file.type === "application/pdf";
            return (
              <div
                key={`${file.name}-${file.size}-${index}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#D5EE9A] bg-[#ECFAD0]/55 p-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {isPdf ? (
                    <FileText className="h-4 w-4 shrink-0 text-[#991B1B]" />
                  ) : (
                    <ImageIcon className="h-4 w-4 shrink-0 text-[#17406B]" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#171717]">{file.name}</p>
                    <p className="text-xs text-[#57534E]">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removePending(index)}
                  aria-label={`Remove ${file.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
