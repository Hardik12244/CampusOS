import { publicEnv } from "./env";

export type AccountStatus = "ACTIVE" | "SUSPENDED" | "DELETED";
export type PlatformRole = "USER" | "PLATFORM_ADMIN";
export type CollegeRole = "STUDENT" | "COLLEGE_ADMIN";
export type CollegeVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface CollegeSummary {
  id: string;
  name: string;
  slug: string;
  shortName: string | null;
  university?: string | null;
  city: string | null;
  state: string | null;
  logoUrl: string | null;
  description?: string | null;
  configuredEmailDomainsCount?: number;
}

export interface CollegesPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export interface CollegesListResponse {
  colleges: CollegeSummary[];
  pagination?: CollegesPagination;
}

export interface MembershipItem {
  id: string;
  collegeId: string;
  role: CollegeRole;
  verificationStatus: CollegeVerificationStatus;
  verifiedAt: string | null;
  createdAt: string;
  college: CollegeSummary;
}

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  profileImageUrl: string | null;
  bio: string | null;
  course: string | null;
  branch: string | null;
  graduationYear: number | null;
  skills: string[];
  interests: string[];
  profileCompletedAt: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  accountStatus: AccountStatus;
  platformRole: PlatformRole;
  createdAt: string;
}

export interface AuthSessionData {
  user: AuthUser;
  profile: UserProfile | null;
  memberships: MembershipItem[];
}

export interface PublicStudentProfile extends UserProfile {
  createdAt: string;
  colleges: Array<{
    id: string;
    name: string;
    slug: string;
    shortName: string | null;
    logoUrl: string | null;
    city: string | null;
    state: string | null;
    verificationStatus: CollegeVerificationStatus;
  }>;
}

export interface EmailDeliveryInfo {
  delivered: boolean;
  provider: "development" | "resend";
  messageId?: string;
}

export type AssignmentCategory =
  | "HANDWRITTEN_ASSIGNMENTS"
  | "ASSIGNMENT_WRITING_FORMATTING"
  | "PRACTICAL_FILES"
  | "PROJECT_DOCUMENTATION"
  | "PRESENTATIONS_PPTS"
  | "NOTES_PREPARATION"
  | "TUTORING_SUBJECT_ASSISTANCE"
  | "OTHER";

export type AssignmentRequestStatus = "OPEN" | "CLOSED" | "CANCELLED";

export type AssignmentSortOption =
  "newest" | "oldest" | "budget_asc" | "budget_desc" | "deadline_asc";

export type AssignmentDeadlineFilter = "all" | "24h" | "7d" | "30d";

export interface AssignmentAttachmentItem {
  id: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface AssignmentRequesterInfo {
  fullName: string;
  username: string;
  profileImageUrl: string | null;
  course: string | null;
  branch: string | null;
  graduationYear: number | null;
}

export interface AssignmentRequestItem {
  id: string;
  title: string;
  description: string;
  additionalInstructions: string | null;
  category: AssignmentCategory;
  budgetPaise: number;
  isBudgetFlexible: boolean;
  deadline: string;
  status: AssignmentRequestStatus;
  collegeId: string;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  requester: AssignmentRequesterInfo;
  college: {
    id: string;
    name: string;
    slug: string;
    shortName: string | null;
    city: string | null;
    state: string | null;
  };
  attachments: AssignmentAttachmentItem[];
  attachmentCount: number;
}

export interface AssignmentsPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export interface AssignmentsListResponse {
  requests: AssignmentRequestItem[];
  pagination: AssignmentsPagination;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ path: string; message: string }>;
  };
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    formData?: FormData;
    signal?: AbortSignal;
    collegeId?: string;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "X-CampusOS-Request": "1",
  };
  if (options.collegeId) {
    headers["X-CampusOS-College-Id"] = options.collegeId;
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${publicEnv.NEXT_PUBLIC_API_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers,
    body,
    signal: options.signal,
  });

  if (!response.ok) {
    let payload: ErrorPayload = {};
    try {
      payload = (await response.json()) as ErrorPayload;
    } catch {
      // Ignore non-JSON error body
    }

    throw new ApiClientError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? `Request failed with status ${response.status}`,
      payload.error?.details,
    );
  }

  return (await response.json()) as T;
}
