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
  "AWARDED" | "IN_PROGRESS" | "SUBMITTED" | "REVISION_REQUESTED" | "COMPLETED" | "CANCELLED";

export type CancellationRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED";

export type JobActivityType =
  | "JOB_AWARDED"
  | "WORK_STARTED"
  | "DELIVERABLE_SUBMITTED"
  | "REVISION_REQUESTED"
  | "REVISED_DELIVERABLE_SUBMITTED"
  | "DELIVERY_APPROVED"
  | "CANCELLATION_INITIATED"
  | "CANCELLATION_ACCEPTED"
  | "CANCELLATION_REJECTED"
  | "REVIEW_SUBMITTED"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESOLVED"
  | "PAYMENT_UPDATED";

export type JobPaymentState =
  | "NOT_REQUIRED"
  | "AWAITING_PAYMENT"
  | "PAYMENT_PENDING"
  | "PAID"
  | "WORK_IN_PROGRESS"
  | "SUBMITTED"
  | "REVISION_REQUESTED"
  | "APPROVED"
  | "SETTLEMENT_PENDING"
  | "SETTLEMENT_INITIATED"
  | "SETTLED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "DISPUTED"
  | "PAYMENT_FAILED"
  | "SETTLEMENT_FAILED";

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
  jobStatus: JobStatus;
  paymentState?: JobPaymentState;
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
  | "JOB_COMPLETED"
  | "JOB_CANCELLED"
  | "CANCELLATION_REQUESTED"
  | "CANCELLATION_REJECTED"
  | "REVIEW_RECEIVED"
  | "SYSTEM_ANNOUNCEMENT"
  | "PAYMENT_CONFIRMED"
  | "SETTLEMENT_UPDATED"
  | "REFUND_UPDATED"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESOLVED"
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

export type PaymentStatus =
  | "CREATED"
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED";

export type VendorAccountType = "UPI" | "BANK";
export type VendorStatus = "PENDING" | "ACTIVE" | "ACTION_REQUIRED" | "BLOCKED";
export type SplitOrderStatus =
  | "NOT_REQUESTED"
  | "PENDING_SPLIT"
  | "SPLIT_CREATED"
  | "SETTLEMENT_INITIATED"
  | "SETTLED"
  | "FAILED"
  | "REVERSED";
export type RefundStatus = "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED";

export type PaymentMode = "MOCK" | "CASHFREE_SANDBOX";

export interface CashfreeSandboxInfo {
  environment: "sandbox" | "mock";
  paymentMode: PaymentMode;
  provider: string;
  isDemoMode: boolean;
  sandboxOnly: true;
  liveEnabled: false;
  baseUrl: string;
  apiVersion: string;
  platformFeeBps: number;
  configured: boolean;
  limitations: string[];
}

export interface MakerPayoutAccountItem {
  id: string;
  userId: string;
  paymentMode: PaymentMode;
  provider: string;
  cashfreeVendorId: string;
  accountType: VendorAccountType;
  displayName: string;
  email: string;
  phone: string;
  upiVpa: string | null;
  bankAccountLast4: string | null;
  bankIfsc: string | null;
  accountHolderName: string;
  scheduleOption: number;
  status: VendorStatus;
  isSandboxVendor: boolean;
  failureReason?: string | null;
  verificationNotes?: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DisputeStatus =
  "OPEN" | "UNDER_REVIEW" | "RESOLVED_REFUND" | "RESOLVED_RELEASE" | "REJECTED";

export type DisputeResolutionDecision =
  "NO_ACTION" | "REFUND_CLIENT" | "RELEASE_TO_MAKER" | "PARTIAL_SPLIT" | "REJECT_DISPUTE";

export interface PaymentEventItem {
  id: string;
  jobId: string;
  paymentOrderId: string | null;
  disputeId: string | null;
  paymentMode: PaymentMode;
  provider: string;
  eventType: string;
  source: string;
  previousState: string | null;
  nextState: string | null;
  amountPaise: number | null;
  actorId: string | null;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface JobDisputeSummary {
  id: string;
  status: DisputeStatus;
  decision: DisputeResolutionDecision | null;
  reason: string;
  evidenceNotes: string | null;
  resolutionNote: string | null;
  raisedById: string;
  againstUserId: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface JobSplitSettlementItem {
  id: string;
  paymentOrderId: string;
  vendorId: string;
  splitAmountPaise: number;
  commissionAmountPaise: number;
  splitMode: string;
  settlementId: string | null;
  utr: string | null;
  settlementStatus: SplitOrderStatus;
  settledAmountPaise: number | null;
  serviceChargePaise: number | null;
  serviceTaxPaise: number | null;
  settlementEligibilityAt: string | null;
  settlementInitiatedAt: string | null;
  settledAt: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobRefundItem {
  id: string;
  paymentOrderId: string;
  refundId: string;
  cfRefundId: string | null;
  amountPaise: number;
  reason: string;
  sandboxSimulationStatus: string | null;
  status: RefundStatus;
  refundArn: string | null;
  initiatedById: string;
  processedAt: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobPaymentOrderItem {
  id: string;
  jobId: string;
  paymentMode: PaymentMode;
  provider: string;
  orderId: string;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  paymentSessionId: string | null;
  payerId: string;
  payeeId: string;
  currency: string;
  acceptedBidSnapshotPaise: number;
  grossAmountPaise: number;
  platformFeeBps: number;
  platformFeePaise: number;
  makerSharePaise: number;
  refundedAmountPaise: number;
  status: PaymentStatus;
  splitStatus: SplitOrderStatus;
  isSandbox: boolean;
  isSimulated: boolean;
  paidAt: string | null;
  webhookReceivedAt: string | null;
  expiresAt: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  splitSettlement: JobSplitSettlementItem | null;
  refunds: JobRefundItem[];
}

export interface JobPaymentOverviewResponse {
  sandbox: CashfreeSandboxInfo;
  job: {
    id: string;
    title: string;
    jobStatus: JobStatus;
    paymentState: JobPaymentState;
    agreedPricePaise: number;
    agreedDeadline: string;
    requesterId: string;
    providerId: string;
    viewerRole: "REQUESTER" | "PROVIDER" | "ADMIN";
  };
  breakdown: {
    grossAmountPaise: number;
    platformFeeBps: number;
    platformFeePaise: number;
    makerSharePaise: number;
  };
  makerPayoutReady: boolean;
  makerVendorStatus: VendorStatus | null;
  activeOrder: JobPaymentOrderItem | null;
  orders: JobPaymentOrderItem[];
  paymentEvents: PaymentEventItem[];
  disputes: JobDisputeSummary[];
}

export interface MakerEarningsResponse {
  sandbox: CashfreeSandboxInfo;
  payoutAccount: MakerPayoutAccountItem | null;
  summary: {
    paidOrdersCount: number;
    grossEarnedPaise: number;
    platformFeesPaise: number;
    netMakerSharePaise: number;
    settledPaise: number;
    pendingSettlementPaise: number;
    refundedPaise: number;
  };
  orders: Array<
    JobPaymentOrderItem & {
      job: {
        id: string;
        title: string;
        jobStatus: JobStatus;
        agreedPricePaise: number;
        agreedDeadline: string;
      };
      payer: {
        id: string;
        fullName: string;
        username: string;
        profileImageUrl: string | null;
      };
    }
  >;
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
