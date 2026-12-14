import { publicEnv } from "./env";

export type AccountStatus = "ACTIVE" | "SUSPENDED" | "DELETED";
export type PlatformRole = "USER" | "PLATFORM_ADMIN";
export type CollegeRole = "STUDENT" | "COLLEGE_ADMIN";
export type CollegeMembershipStatus = "ACTIVE" | "REMOVED";
export type CollegeMembershipSource = "SELF_DECLARED" | "EMAIL_DOMAIN" | "ADMIN_ASSIGNED";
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
  status?: CollegeMembershipStatus;
  source?: CollegeMembershipSource;
  verificationStatus: CollegeVerificationStatus;
  verifiedAt: string | null;
  createdAt: string;
  college: CollegeSummary;
}

export type DirectPaymentMethod = "UPI" | "CASH";
export type UpiVisibility = "PUBLIC" | "JOB_PARTICIPANTS_ONLY";
export type AmendmentStatus = "PENDING" | "APPROVED" | "REJECTED";
export type HandoverParticipantRole = "REQUESTER" | "PROVIDER";
export type DisputeReasonCategory =
  | "WORK_INCOMPLETE"
  | "REQUIREMENTS_MISMATCH"
  | "MAKER_NO_SHOW"
  | "CLIENT_NO_SHOW"
  | "NON_PAYMENT_AFTER_HANDOVER"
  | "NON_HANDOVER"
  | "PAYMENT_DISAGREEMENT"
  | "OTHER";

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
  upiId?: string | null;
  upiQrUrl?: string | null;
  upiVisibility?: UpiVisibility;
  profileCompletedAt: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  accountStatus: AccountStatus;
  platformRole: PlatformRole;
  restrictedUntil?: string | null;
  restrictionReason?: string | null;
  hasPassword?: boolean;
  googleLinked?: boolean;
  createdAt: string;
}

export interface AuthSessionData {
  user: AuthUser;
  profile: UserProfile | null;
  memberships: MembershipItem[];
}

export interface PublicProfileReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  jobId: string;
  assignmentTitle: string;
  reviewer: {
    fullName: string;
    username: string;
    profileImageUrl: string | null;
  };
}

export interface PublicStudentProfile extends UserProfile {
  userId: string;
  createdAt: string;
  colleges: Array<{
    id: string;
    name: string;
    slug: string;
    shortName: string | null;
    logoUrl: string | null;
    city: string | null;
    state: string | null;
    status?: CollegeMembershipStatus;
    source?: CollegeMembershipSource;
    verificationStatus: CollegeVerificationStatus;
  }>;
  trustStats?: {
    completedJobsCount: number;
    cancelledJobsCount: number;
    noShowCount: number;
  };
  blockStatus?: {
    isBlockedByViewer: boolean;
    hasBlockedViewer: boolean;
  };
  ratingSummary: {
    averageRating: number | null;
    reviewCount: number;
  };
  reviews: PublicProfileReviewItem[];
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

export type AssignmentRequestStatus = "OPEN" | "AWARDED" | "CLOSED" | "CANCELLED";

export type BidStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN";

export type JobAgreementStatus = "ACTIVE";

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

export interface AssignmentStudentSummary {
  fullName: string;
  username: string;
  profileImageUrl: string | null;
  bio?: string | null;
  course: string | null;
  branch: string | null;
  graduationYear: number | null;
}

export type AssignmentRequesterInfo = AssignmentStudentSummary;

export interface BidItem {
  id: string;
  assignmentRequestId: string;
  providerId: string;
  collegeId: string;
  proposedPricePaise: number;
  message: string;
  status: BidStatus;
  withdrawnAt: string | null;
  rejectedAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  provider: AssignmentStudentSummary;
}

export interface MyBidSummaryItem {
  id: string;
  assignmentRequestId: string;
  providerId: string;
  collegeId: string;
  proposedPricePaise: number;
  message: string;
  status: BidStatus;
  withdrawnAt: string | null;
  rejectedAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequestAgreementSummary {
  id: string;
  assignmentRequestId: string;
  acceptedBidId: string;
  requesterId: string;
  providerId: string;
  agreedPricePaise: number;
  agreedDeadline: string;
  status: JobAgreementStatus;
  createdAt: string;
  updatedAt: string;
  requester: AssignmentStudentSummary;
  provider: AssignmentStudentSummary;
}

export interface AssignmentBudgetHistoryItem {
  id: string;
  previousBudgetPaise: number;
  newBudgetPaise: number;
  reason: string | null;
  createdAt: string;
}

export interface AssignmentRequestItem {
  id: string;
  title: string;
  description: string;
  additionalInstructions: string | null;
  category: AssignmentCategory;
  budgetPaise: number;
  originalBudgetPaise: number;
  isBudgetFlexible: boolean;
  budgetHistory?: AssignmentBudgetHistoryItem[];
  deadline: string;
  status: AssignmentRequestStatus;
  awardedAt: string | null;
  collegeId: string;
  requesterId: string;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  isSelectedProvider?: boolean;
  requester: AssignmentStudentSummary;
  selectedProvider: AssignmentStudentSummary | null;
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
  proposalCount: number;
  agreement: RequestAgreementSummary | null;
  myBid?: MyBidSummaryItem | null;
}

export type BidSortOption = "price_asc" | "price_desc" | "newest" | "oldest";

export interface BidsListSummary {
  pendingCount: number;
  acceptedCount: number;
  rejectedCount: number;
  withdrawnCount: number;
  activeProposalCount: number;
  totalReceivedEver: number;
}

export interface BidsMarketInsights {
  originalBudgetPaise: number;
  currentBudgetPaise: number;
  lowestBidPaise: number | null;
  highestBidPaise: number | null;
  averageBidPaise: number | null;
  activeBidCount: number;
}

export interface BidsListResponse {
  bids: BidItem[];
  summary: BidsListSummary;
  insights: BidsMarketInsights;
  pagination: AssignmentsPagination;
}

export interface AnonymizedCompetingBidItem {
  id: string;
  proposedPricePaise: number;
  status: BidStatus;
  createdAt: string;
  updatedAt: string;
  isOwnBid: boolean;
  isLowestBid: boolean;
}

export interface PublicBiddingInsightsResponse {
  requestId: string;
  requestStatus: AssignmentRequestStatus;
  isOwner: boolean;
  stats: BidsMarketInsights;
  acceptedBid: {
    id: string;
    proposedPricePaise: number;
    acceptedAt: string | null;
    createdAt: string;
    isOwnBid: boolean;
  } | null;
  myBid: {
    id: string;
    proposedPricePaise: number;
    status: BidStatus;
    createdAt: string;
    updatedAt: string;
  } | null;
  myPosition: {
    bidId: string;
    proposedPricePaise: number;
    rank: number;
    totalActiveBids: number;
    differenceFromLowestPaise: number;
    differenceFromOriginalBudgetPaise: number;
    differenceFromCurrentBudgetPaise: number;
  } | null;
  bids: AnonymizedCompetingBidItem[];
}

export interface MyBidItem extends BidItem {
  assignmentRequest: {
    id: string;
    title: string;
    category: AssignmentCategory;
    budgetPaise: number;
    isBudgetFlexible: boolean;
    deadline: string;
    status: AssignmentRequestStatus;
    awardedAt: string | null;
    collegeId: string;
    college: {
      id: string;
      name: string;
      slug: string;
      shortName: string | null;
    };
    requester: AssignmentStudentSummary;
  };
  agreement: {
    id: string;
    agreedPricePaise: number;
    agreedDeadline: string;
    status: JobAgreementStatus;
    createdAt: string;
  } | null;
}

export interface MyBidsListResponse {
  bids: MyBidItem[];
  pagination: AssignmentsPagination;
}

export interface JobAgreementItem {
  id: string;
  assignmentRequestId: string;
  acceptedBidId: string;
  requesterId: string;
  providerId: string;
  collegeId: string;
  agreedPricePaise: number;
  agreedDeadline: string;
  status: JobAgreementStatus;
  createdAt: string;
  updatedAt: string;
  viewerRole: "REQUESTER" | "PROVIDER";
  assignmentRequest: {
    id: string;
    title: string;
    category: AssignmentCategory;
    budgetPaise: number;
    deadline: string;
    status: AssignmentRequestStatus;
    college: {
      id: string;
      name: string;
      slug: string;
      shortName: string | null;
    };
  };
  acceptedBid: {
    id: string;
    proposedPricePaise: number;
    message: string;
    acceptedAt: string | null;
    createdAt: string;
  };
  requester: AssignmentStudentSummary;
  provider: AssignmentStudentSummary;
}

export interface AgreementsListResponse {
  agreements: JobAgreementItem[];
  pagination: AssignmentsPagination;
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

export interface MyAssignmentRequestItem extends AssignmentRequestItem {
  pendingProposalCount: number;
  unreadBidNotificationCount: number;
  bidInsights: BidsMarketInsights;
}

export interface MyAssignmentsListResponse {
  requests: MyAssignmentRequestItem[];
  pagination: AssignmentsPagination;
}

export type JobStatus =
  | "AWARDED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "REVISION_REQUESTED"
  | "HANDOVER_SCHEDULED"
  | "AWAITING_MUTUAL_CONFIRMATION"
  | "COMPLETED"
  | "DISPUTED"
  | "CANCELLED";

export type CancellationRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED";

export type JobActivityType =
  | "JOB_AWARDED"
  | "WORK_STARTED"
  | "DELIVERABLE_SUBMITTED"
  | "REVISION_REQUESTED"
  | "REVISED_DELIVERABLE_SUBMITTED"
  | "DELIVERY_APPROVED"
  | "AMENDMENT_PROPOSED"
  | "AMENDMENT_APPROVED"
  | "AMENDMENT_REJECTED"
  | "READY_FOR_HANDOVER"
  | "HANDOVER_SCHEDULED"
  | "HANDOVER_CONFIRMATION_SUBMITTED"
  | "CANCELLATION_INITIATED"
  | "CANCELLATION_ACCEPTED"
  | "CANCELLATION_REJECTED"
  | "REVIEW_SUBMITTED"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESPONSE_ADDED"
  | "DISPUTE_RESOLVED";

export interface JobAgreementAmendmentItem {
  id: string;
  jobId: string;
  proposedById: string;
  proposedPricePaise: number | null;
  proposedDeadline: string | null;
  proposedConditions: string | null;
  reason: string;
  status: AmendmentStatus;
  respondedById: string | null;
  responseNote: string | null;
  respondedAt: string | null;
  createdAt: string;
  proposedBy: AssignmentStudentSummary;
  respondedBy: AssignmentStudentSummary | null;
}

export interface JobHandoverConfirmationItem {
  id: string;
  userId: string;
  role: HandoverParticipantRole;
  paymentMethod: DirectPaymentMethod;
  agreedAmountPaise: number;
  handoverConfirmedAt: string;
  paymentConfirmedAt: string;
  note: string | null;
  createdAt: string;
}

export interface JobPendingCancellationSummary {
  id: string;
  initiatedById: string;
  reason: string;
  status: CancellationRequestStatus;
  createdAt: string;
}

export interface JobItem {
  id: string;
  assignmentRequestId: string;
  acceptedBidId: string;
  requesterId: string;
  providerId: string;
  collegeId: string;
  agreedPricePaise: number;
  agreedDeadline: string;
  requirementsSnapshot?: string | null;
  additionalConditions?: string | null;
  jobStatus: JobStatus;
  preDisputeJobStatus?: JobStatus | null;
  handoverMethod?: DirectPaymentMethod | null;
  handoverLocation?: string | null;
  handoverScheduledAt?: string | null;
  handoverNotes?: string | null;
  readyForHandoverAt?: string | null;
  handoverConfirmations?: JobHandoverConfirmationItem[];
  amendments?: JobAgreementAmendmentItem[];
  providerUpi?: {
    upiId: string | null;
    upiQrUrl: string | null;
    upiVisibility: UpiVisibility;
  };
  startedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  approvedById: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
  viewerRole: "REQUESTER" | "PROVIDER";
  submissionCount: number;
  reviewCount: number;
  pendingCancellation: JobPendingCancellationSummary | null;
  assignmentRequest: {
    id: string;
    title: string;
    description: string;
    additionalInstructions: string | null;
    category: AssignmentCategory;
    budgetPaise: number;
    deadline: string;
    status: AssignmentRequestStatus;
    college: {
      id: string;
      name: string;
      slug: string;
      shortName: string | null;
      city: string | null;
      state: string | null;
    };
    attachments: AssignmentAttachmentItem[];
  };
  acceptedBid: {
    id: string;
    proposedPricePaise: number;
    message: string;
    createdAt: string;
    acceptedAt: string | null;
  };
  requester: AssignmentStudentSummary;
  provider: AssignmentStudentSummary;
}

export interface JobsListResponse {
  jobs: JobItem[];
  pagination: AssignmentsPagination;
}

export interface JobSubmissionItem {
  id: string;
  jobId: string;
  versionNumber: number;
  submittedById: string;
  message: string;
  revisionRequestedById: string | null;
  revisionMessage: string | null;
  revisionRequestedAt: string | null;
  createdAt: string;
  submittedBy: AssignmentStudentSummary;
  revisionRequestedBy: AssignmentStudentSummary | null;
  attachments: AssignmentAttachmentItem[];
}

export interface JobCancellationItem {
  id: string;
  jobId: string;
  initiatedById: string;
  reason: string;
  status: CancellationRequestStatus;
  respondedById: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  initiatedBy: AssignmentStudentSummary;
  respondedBy: AssignmentStudentSummary | null;
}

export interface JobActivityItem {
  id: string;
  jobId: string;
  actorId: string;
  type: JobActivityType;
  message: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: AssignmentStudentSummary;
}

export interface JobReviewItem {
  id: string;
  jobId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  reviewer: AssignmentStudentSummary;
  reviewee: AssignmentStudentSummary;
}

export interface JobDetailsResponse {
  job: JobItem;
  submissions: JobSubmissionItem[];
  cancellationRequests: JobCancellationItem[];
  activities: JobActivityItem[];
  reviews: JobReviewItem[];
  myReview: JobReviewItem | null;
}

export type ConversationType = "DIRECT" | "JOB" | "PRODUCT";
export type MessageType = "TEXT" | "IMAGE" | "FILE" | "SYSTEM";
export type NotificationType =
  | "NEW_MESSAGE"
  | "BID_RECEIVED"
  | "BID_ACCEPTED"
  | "BID_REJECTED"
  | "BUDGET_UPDATED"
  | "JOB_STARTED"
  | "DELIVERABLE_SUBMITTED"
  | "REVISION_REQUESTED"
  | "READY_FOR_HANDOVER"
  | "HANDOVER_SCHEDULED"
  | "HANDOVER_CONFIRMATION_SUBMITTED"
  | "AMENDMENT_PROPOSED"
  | "AMENDMENT_RESPONDED"
  | "JOB_COMPLETED"
  | "JOB_CANCELLED"
  | "CANCELLATION_REQUESTED"
  | "CANCELLATION_REJECTED"
  | "REVIEW_RECEIVED"
  | "SYSTEM_ANNOUNCEMENT"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESPONSE_ADDED"
  | "DISPUTE_RESOLVED"
  | "WARNING_ISSUED"
  | "DEADLINE_REMINDER";

export interface ConversationParticipantSummary {
  userId: string;
  fullName: string;
  username: string;
  profileImageUrl: string | null;
  lastReadMessageId: string | null;
  lastReadAt: string | null;
}

export interface ConversationItem {
  id: string;
  type: ConversationType;
  collegeId: string;
  jobAgreementId: string | null;
  productListingId: string | null;
  productContextTitle: string | null;
  title: string;
  lastMessageId: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
  unreadCount: number;
  myLastReadMessageId: string | null;
  myLastReadAt: string | null;
  otherParticipant: ConversationParticipantSummary | null;
  job: {
    id: string;
    assignmentRequestId: string;
    title: string;
    jobStatus: JobStatus;
    agreedPricePaise: number;
    agreedDeadline: string;
  } | null;
}

export interface MessageAttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  downloadUrl: string;
  createdAt: string;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string | null;
  type: MessageType;
  body: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  sender: {
    id: string;
    fullName: string;
    username: string;
    profileImageUrl: string | null;
  } | null;
  attachments: MessageAttachmentItem[];
}

export interface ConversationsListResponse {
  conversations: ConversationItem[];
  totalUnreadCount: number;
  pagination: AssignmentsPagination;
}

export interface MessagesListResponse {
  conversation: ConversationItem;
  messages: MessageItem[];
  pagination: {
    hasMore: boolean;
    nextCursor: string | null;
  };
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  notifications: NotificationItem[];
  unreadCount: number;
  pagination: AssignmentsPagination;
}

export function getMessageAttachmentUrl(attachmentId: string): string {
  return `${publicEnv.NEXT_PUBLIC_API_URL}/api/messages/attachments/${attachmentId}`;
}

export type DisputeStatus = "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";

export type DisputeResolutionDecision =
  | "NO_FAULT"
  | "MAKER_AT_FAULT"
  | "CLIENT_AT_FAULT"
  | "MUTUAL_SETTLEMENT"
  | "JOB_CANCELLED"
  | "DISMISSED";

export interface DisputeEvidenceAttachmentItem {
  id: string;
  uploadedById: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  createdAt: string;
}

export interface JobDisputeSummary {
  id: string;
  jobId: string;
  status: DisputeStatus;
  reasonCategory: DisputeReasonCategory;
  decision: DisputeResolutionDecision | null;
  reason: string;
  evidenceNotes: string | null;
  evidenceUrls: string[];
  respondentResponse: string | null;
  respondedAt: string | null;
  resolutionNote: string | null;
  raisedById: string;
  againstUserId: string;
  resolvedAt: string | null;
  createdAt: string;
  evidenceAttachments: DisputeEvidenceAttachmentItem[];
  raisedBy?: {
    id: string;
    profile: { fullName: string; username: string; profileImageUrl: string | null } | null;
  };
  againstUser?: {
    id: string;
    profile: { fullName: string; username: string; profileImageUrl: string | null } | null;
  };
}

export type PlanRoleScope = "CLIENT" | "MAKER";
export type PlanBillingKind = "FREE" | "PER_REQUEST" | "WEEKLY_SUBSCRIPTION";
export type PlanSubscriptionStatus = "ACTIVE" | "EXPIRED" | "CANCELLED";
export type PlanPaymentStatus = "NOT_REQUIRED" | "PENDING" | "PAID";

export interface PlanDefinitionItem {
  id: string;
  code: string;
  name: string;
  description: string;
  roleScope: PlanRoleScope;
  billingKind: PlanBillingKind;
  pricePaise: number | null;
  durationDays: number | null;
  isDefined: boolean;
  isAvailableForPurchase: boolean;
  isActive: boolean;
  features: string[];
}

export interface UserPlanSubscriptionItem {
  id: string;
  userId: string;
  planId: string;
  roleScope: PlanRoleScope;
  status: PlanSubscriptionStatus;
  paymentStatus: PlanPaymentStatus;
  startedAt: string;
  expiresAt: string | null;
  renewalEnabled: boolean;
  cancelledAt: string | null;
  plan: PlanDefinitionItem;
}

export interface MonetisationConfigSummary {
  launchModeEnabled: boolean;
  freeLaunchActive: boolean;
  clientRequestFeePaise: number | null;
  makerWeeklyPricePaise: number | null;
  notes: string | null;
}

export interface MonetisationOverviewResponse {
  config: MonetisationConfigSummary & { updatedAt: string };
  plans: PlanDefinitionItem[];
}

export interface MyMonetisationResponse {
  config: MonetisationConfigSummary;
  entitlements: {
    freeLaunchActive: boolean;
    canPostAssignment: boolean;
    effectiveRequestFeePaise: number;
    canSubmitBid: boolean;
    unlimitedBids: boolean;
  };
  activeClientSubscription: UserPlanSubscriptionItem | null;
  activeMakerSubscription: UserPlanSubscriptionItem | null;
  subscriptions: UserPlanSubscriptionItem[];
  plans: PlanDefinitionItem[];
  history: Array<{
    id: string;
    planId: string;
    roleScope: PlanRoleScope;
    eventType: string;
    priceSnapshotPaise: number | null;
    notes: string | null;
    createdAt: string;
    plan: {
      id: string;
      code: string;
      name: string;
      roleScope: PlanRoleScope;
      billingKind: PlanBillingKind;
    };
  }>;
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
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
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
