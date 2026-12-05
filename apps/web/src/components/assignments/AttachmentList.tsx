import { Download, ExternalLink, FileText, Image as ImageIcon } from "lucide-react";
import type { AssignmentAttachmentItem } from "@/lib/api";
import { formatFileSize, getAttachmentAccessUrl } from "@/lib/assignments";

interface AttachmentListProps {
  requestId: string;
  attachments: AssignmentAttachmentItem[];
}

export function AttachmentList({ requestId, attachments }: AttachmentListProps) {
  if (attachments.length === 0) {
    return (
      <p className="text-sm text-[#78716C]">No reference files were attached to this request.</p>
    );
  }

  return (
    <ul className="space-y-2.5">
      {attachments.map((attachment) => {
        const isPdf = attachment.mimeType === "application/pdf";
        const viewUrl = getAttachmentAccessUrl(requestId, attachment.id, false);
        const downloadUrl = getAttachmentAccessUrl(requestId, attachment.id, true);

        return (
          <li
            key={attachment.id}
            className="flex flex-col gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] ${
                  isPdf ? "bg-[#FFE7E7] text-[#7F1D1D]" : "bg-[#DCEEFF] text-[#17406B]"
                }`}
              >
                {isPdf ? <FileText className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#171717]">
                  {attachment.originalFilename}
                </p>
                <p className="text-xs text-[#78716C]">
                  {isPdf ? "PDF Document" : attachment.mimeType.replace("image/", "").toUpperCase()}{" "}
                  · {formatFileSize(attachment.sizeBytes)}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <a
                href={viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View
              </a>
              <a
                href={downloadUrl}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#171717] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#2a2a2a]"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
