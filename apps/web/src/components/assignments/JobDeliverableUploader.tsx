"use client";

import { FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import {
  DELIVERABLE_ACCEPT_EXTENSIONS,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_COUNT,
  formatFileSize,
} from "@/lib/assignments";

interface JobDeliverableUploaderProps {
  files: File[];
  onFilesChange: (nextFiles: File[]) => void;
}

function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

export function JobDeliverableUploader({ files, onFilesChange }: JobDeliverableUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleFilePick(event: ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (chosen.length === 0) return;

    if (files.length + chosen.length > MAX_ATTACHMENT_COUNT) {
      setErrorMsg(`You can attach up to ${MAX_ATTACHMENT_COUNT} deliverable files.`);
      return;
    }

    const accepted: File[] = [];
    for (const file of chosen) {
      const ext = getFileExtension(file.name);
      if (!DELIVERABLE_ACCEPT_EXTENSIONS.has(ext)) {
        setErrorMsg(
          `"${file.name}" is not supported. Allowed: PDF, DOC, DOCX, PPT, PPTX, JPG, JPEG, PNG.`,
        );
        return;
      }
      if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
        setErrorMsg(`"${file.name}" exceeds the ${formatFileSize(MAX_ATTACHMENT_BYTES)} limit.`);
        return;
      }
      accepted.push(file);
    }

    onFilesChange([...files, ...accepted]);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-[#171717]">Deliverable files (optional)</span>
        <span className="text-xs text-[#78716C]">
          {files.length}/{MAX_ATTACHMENT_COUNT} files · max 5 MB each
        </span>
      </div>

      <div className="rounded-3xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] p-5 text-center">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png"
          onChange={handleFilePick}
          className="sr-only"
          aria-label="Upload deliverable files"
        />
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-[#E7E5E0] bg-white text-[#171717]">
          <Upload className="h-4 w-4" />
        </div>
        <p className="mt-2.5 text-sm font-medium text-[#171717]">Upload completed work files</p>
        <p className="mt-1 text-xs text-[#78716C]">
          PDF, DOC, DOCX, PPT, PPTX, JPG, JPEG, and PNG supported. Shared privately with the
          requester.
        </p>
        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={files.length >= MAX_ATTACHMENT_COUNT}
            onClick={() => inputRef.current?.click()}
          >
            <Paperclip className="h-3.5 w-3.5" />
            Choose files
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
        >
          {errorMsg}
        </div>
      )}

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file, idx) => {
            const isImage = file.type.startsWith("image/");
            return (
              <li
                key={`${file.name}-${file.size}-${idx}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-white px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#ECFAD0] text-[#2F5200]">
                    {isImage ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#171717]">{file.name}</p>
                    <p className="text-xs text-[#78716C]">
                      {formatFileSize(file.size)} · Ready to submit
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onFilesChange(files.filter((_, i) => i !== idx))}
                  aria-label={`Remove ${file.name}`}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#78716C] transition-colors hover:bg-[#FFE7E7] hover:text-[#991B1B]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
