import type {
  AssignmentCategory,
  AssignmentRequestStatus,
  BidStatus,
  JobAgreementStatus,
  JobStatus,
} from "./api";
import type { BadgeTone } from "@/components/ui/Badge";
import { publicEnv } from "./env";

export interface CategoryMeta {
  value: AssignmentCategory;
  label: string;
  shortLabel: string;
  tone: BadgeTone;
}

export const ASSIGNMENT_CATEGORIES: readonly CategoryMeta[] = [
  {
    value: "HANDWRITTEN_ASSIGNMENTS",
    label: "Handwritten Assignments",
    shortLabel: "Handwritten",
    tone: "butter",
  },
  {
    value: "ASSIGNMENT_WRITING_FORMATTING",
    label: "Assignment Writing and Formatting",
    shortLabel: "Writing & Format",
    tone: "lavender",
  },
  {
    value: "PRACTICAL_FILES",
    label: "Practical Files",
    shortLabel: "Practical Files",
    tone: "sky",
  },
  {
    value: "PROJECT_DOCUMENTATION",
    label: "Project Documentation",
    shortLabel: "Project Docs",
    tone: "lime",
  },
  {
    value: "PRESENTATIONS_PPTS",
    label: "Presentations and PPTs",
    shortLabel: "PPTs & Slides",
    tone: "coral",
  },
  {
    value: "NOTES_PREPARATION",
    label: "Notes Preparation",
    shortLabel: "Notes",
    tone: "butter",
  },
  {
    value: "TUTORING_SUBJECT_ASSISTANCE",
    label: "Tutoring and Subject Assistance",
    shortLabel: "Tutoring",
    tone: "sky",
  },
  {
    value: "OTHER",
    label: "Other",
    shortLabel: "Other",
    tone: "neutral",
  },
] as const;

export const CATEGORY_MAP: Record<AssignmentCategory, CategoryMeta> = Object.fromEntries(
  ASSIGNMENT_CATEGORIES.map((item) => [item.value, item]),
) as Record<AssignmentCategory, CategoryMeta>;

export const STATUS_META: Record<AssignmentRequestStatus, { label: string; tone: BadgeTone }> = {
  OPEN: { label: "Open", tone: "lime" },
  AWARDED: { label: "Awarded", tone: "lavender" },
  CLOSED: { label: "Closed", tone: "butter" },
  CANCELLED: { label: "Cancelled", tone: "coral" },
};

export const BID_STATUS_META: Record<BidStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Pending review", tone: "butter" },
  ACCEPTED: { label: "Accepted", tone: "lime" },
  REJECTED: { label: "Not selected", tone: "coral" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
};

export const AGREEMENT_STATUS_META: Record<JobAgreementStatus, { label: string; tone: BadgeTone }> =
  {
    ACTIVE: { label: "Active agreement", tone: "lime" },
  };

export const JOB_STATUS_META: Record<JobStatus, { label: string; tone: BadgeTone }> = {
  AWARDED: { label: "Awarded", tone: "lavender" },
  IN_PROGRESS: { label: "In Progress", tone: "sky" },
  SUBMITTED: { label: "Ready for Handover", tone: "butter" },
  REVISION_REQUESTED: { label: "Revision Requested", tone: "coral" },
  HANDOVER_SCHEDULED: { label: "Handover Scheduled", tone: "sky" },
  AWAITING_MUTUAL_CONFIRMATION: { label: "Awaiting Mutual Confirmation", tone: "butter" },
  COMPLETED: { label: "Completed", tone: "lime" },
  DISPUTED: { label: "Disputed", tone: "coral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "budget_asc", label: "Lowest budget" },
  { value: "budget_desc", label: "Highest budget" },
  { value: "deadline_asc", label: "Deadline approaching" },
] as const;

export const DEADLINE_FILTER_OPTIONS = [
  { value: "all", label: "Any deadline" },
  { value: "24h", label: "Within 24 hours" },
  { value: "7d", label: "Within 7 days" },
  { value: "30d", label: "Within 30 days" },
] as const;

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_COUNT = 5;
export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const DELIVERABLE_ACCEPT_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".jpg",
  ".jpeg",
  ".png",
]);

export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(rupees);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatLocalDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function toLocalDateTimeInputValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 48 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (num: number) => String(num).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatRelativeTime(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return "";
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(timestamp));
}

export function getAttachmentAccessUrl(
  requestId: string,
  attachmentId: string,
  download = false,
): string {
  const base = `${publicEnv.NEXT_PUBLIC_API_URL}/api/assignment-requests/${encodeURIComponent(requestId)}/attachments/${encodeURIComponent(attachmentId)}`;
  return download ? `${base}?download=1` : base;
}

export function getJobDeliverableAccessUrl(
  jobId: string,
  submissionId: string,
  attachmentId: string,
  download = false,
): string {
  const base = `${publicEnv.NEXT_PUBLIC_API_URL}/api/jobs/${encodeURIComponent(jobId)}/submissions/${encodeURIComponent(submissionId)}/attachments/${encodeURIComponent(attachmentId)}`;
  return download ? `${base}?download=1` : base;
}

export const ASSIGNMENT_DESCRIPTION_MIN_LENGTH = 20;
export const ASSIGNMENT_DESCRIPTION_MAX_LENGTH = 4000;

export function validateAssignmentDescription(description: string): string | null {
  const length = description.trim().length;
  if (length < ASSIGNMENT_DESCRIPTION_MIN_LENGTH) {
    return `Description must be at least ${ASSIGNMENT_DESCRIPTION_MIN_LENGTH} characters`;
  }
  if (length > ASSIGNMENT_DESCRIPTION_MAX_LENGTH) {
    return `Description must be at most ${ASSIGNMENT_DESCRIPTION_MAX_LENGTH} characters`;
  }
  return null;
}
