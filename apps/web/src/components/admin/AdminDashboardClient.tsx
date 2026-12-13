"use client";

import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  FlaskConical,
  IndianRupee,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type CashfreeSandboxInfo,
  type DisputeResolutionDecision,
  type DisputeStatus,
  type PaymentMode,
  type PaymentStatus,
  type SplitOrderStatus,
} from "@/lib/api";
import { formatInrFromPaise } from "@/lib/assignments";
import { publicEnv } from "@/lib/env";
import {
  JobStatusDistributionCard,
  MiniBarChart,
  PaymentVolumeChart,
  type DailyCountPoint,
  type DailyVolumePoint,
  type JobDistributionPoint,
} from "./AdminCharts";

type AdminTab = "overview" | "users" | "jobs" | "payments" | "disputes" | "reports";

interface OverviewResponse {
  paymentEnvironment: CashfreeSandboxInfo;
  kpis: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalRequests: number;
    openRequests: number;
    totalBids: number;
    totalJobs: number;
    inProgressJobs: number;
    completedJobs: number;
    cancelledJobs: number;
    disputedJobs: number;
    openDisputes: number;
    openReports: number;
    paymentVolumePaise: number;
    platformFeesPaise: number;
    pendingSettlementsCount: number;
    pendingSettlementPaise: number;
    settledCount: number;
    settledPaise: number;
    refundTotalPaise: number;
  };
  financialsByMode: {
    MOCK: {
      ordersCount: number;
      paidOrdersCount: number;
      paymentVolumePaise: number;
      platformFeesPaise: number;
      pendingSettlementsCount: number;
      pendingSettlementPaise: number;
      settledCount: number;
      settledPaise: number;
      refundTotalPaise: number;
      failedPaymentsCount: number;
    };
    CASHFREE_SANDBOX: {
      ordersCount: number;
      paidOrdersCount: number;
      paymentVolumePaise: number;
      platformFeesPaise: number;
      pendingSettlementsCount: number;
      pendingSettlementPaise: number;
      settledCount: number;
      settledPaise: number;
      refundTotalPaise: number;
      failedPaymentsCount: number;
    };
  };
  charts: {
    registrationsOverTime: DailyCountPoint[];
    requestsOverTime: DailyCountPoint[];
    completedJobsOverTime: DailyCountPoint[];
    paymentVolumeOverTime: DailyVolumePoint[];
    jobStatusDistribution: JobDistributionPoint[];
  };
}

interface AdminUserRow {
  id: string;
  email: string;
  accountStatus: "ACTIVE" | "SUSPENDED" | "DELETED";
  platformRole: "USER" | "PLATFORM_ADMIN";
  emailVerifiedAt: string | null;
  createdAt: string;
  reportsCount: number;
  profile: {
    fullName: string;
    username: string;
    profileImageUrl: string | null;
    course: string | null;
    branch: string | null;
    graduationYear: number | null;
  } | null;
  memberships: Array<{
    college: { id: string; name: string; shortName: string | null };
    verificationStatus: string;
    status: string;
  }>;
  _count: {
    assignmentRequests: number;
    bids: number;
    requesterAgreements: number;
    providerAgreements: number;
    reviewsReceived: number;
  };
}

interface AdminUserDetail {
  id: string;
  email: string;
  accountStatus: string;
  platformRole: string;
  createdAt: string;
  profile: {
    fullName: string;
    username: string;
    bio: string | null;
    course: string | null;
    branch: string | null;
  } | null;
  assignmentRequests: Array<{
    id: string;
    title: string;
    status: string;
    budgetPaise: number;
    createdAt: string;
  }>;
  bids: Array<{
    id: string;
    proposedPricePaise: number;
    status: string;
    assignmentRequest: { id: string; title: string };
  }>;
  requesterAgreements: Array<{
    id: string;
    jobStatus: string;
    paymentState: string;
    agreedPricePaise: number;
    assignmentRequest: { title: string };
  }>;
  providerAgreements: Array<{
    id: string;
    jobStatus: string;
    paymentState: string;
    agreedPricePaise: number;
    assignmentRequest: { title: string };
  }>;
  reviewsReceived: Array<{
    id: string;
    rating: number;
    comment: string | null;
    reviewer: { profile: { fullName: string } | null };
  }>;
  jobActivities: Array<{
    id: string;
    jobId: string;
    type: string;
    message: string | null;
    createdAt: string;
  }>;
}

interface AdminJobRow {
  id: string;
  jobStatus: string;
  paymentState: string;
  agreedPricePaise: number;
  agreedDeadline: string;
  isOverdue: boolean;
  assignmentRequest: { id: string; title: string; category: string; status: string };
  college: { id: string; name: string; shortName: string | null };
  requester: { id: string; email: string; profile: { fullName: string; username: string } | null };
  provider: { id: string; email: string; profile: { fullName: string; username: string } | null };
  paymentOrders: Array<{
    orderId: string;
    paymentMode: PaymentMode;
    status: PaymentStatus;
    splitStatus: SplitOrderStatus;
  }>;
  _count: { submissions: number; disputes: number };
}

interface AdminRequestRow {
  id: string;
  title: string;
  category: string;
  budgetPaise: number;
  deadline: string;
  status: string;
  deletedAt: string | null;
  moderationReason: string | null;
  createdAt: string;
  college: { name: string; shortName: string | null };
  requester: { email: string; profile: { fullName: string; username: string } | null };
  _count: { bids: number; moderationReports: number };
}

interface AdminPaymentRow {
  id: string;
  jobId: string;
  orderId: string;
  paymentMode: PaymentMode;
  provider: string;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  grossAmountPaise: number;
  platformFeePaise: number;
  makerSharePaise: number;
  refundedAmountPaise: number;
  status: PaymentStatus;
  splitStatus: SplitOrderStatus;
  createdAt: string;
  payer: { email: string; profile: { fullName: string } | null };
  payee: { email: string; profile: { fullName: string } | null };
  job: {
    id: string;
    jobStatus: string;
    paymentState: string;
    assignmentRequest: { title: string };
    disputes: Array<{ id: string; status: string }>;
  };
  splitSettlement: {
    vendorId: string;
    settlementId: string | null;
    utr: string | null;
    settlementStatus: SplitOrderStatus;
  } | null;
  refunds: Array<{
    id: string;
    refundId: string;
    amountPaise: number;
    status: string;
    refundArn: string | null;
  }>;
}

interface AdminWebhookRow {
  id: string;
  eventKey: string;
  paymentMode: PaymentMode;
  eventType: string;
  orderId: string | null;
  vendorId: string | null;
  signatureVerified: boolean;
  isDuplicateAttempt: boolean;
  duplicateCount: number;
  lastAttemptAt: string | null;
  processedAt: string | null;
  processingError: string | null;
  createdAt: string;
}

interface AdminPaymentEventRow {
  id: string;
  jobId: string;
  paymentMode: PaymentMode;
  provider: string;
  eventType: string;
  source: string;
  previousState: string | null;
  nextState: string | null;
  amountPaise: number | null;
  message: string;
  createdAt: string;
  paymentOrder: { orderId: string } | null;
  job: { assignmentRequest: { title: string } };
}

interface AdminDisputeRow {
  id: string;
  jobId: string;
  status: DisputeStatus;
  decision: DisputeResolutionDecision | null;
  reason: string;
  evidenceNotes: string | null;
  adminNotes: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  job: {
    id: string;
    jobStatus: string;
    paymentState: string;
    agreedPricePaise: number;
    assignmentRequest: { title: string };
  };
  paymentOrder: {
    orderId: string;
    paymentMode: PaymentMode;
    provider: string;
    status: PaymentStatus;
    splitStatus: SplitOrderStatus;
    grossAmountPaise: number;
  } | null;
  raisedBy: { id: string; email: string; profile: { fullName: string; username: string } | null };
  againstUser: {
    id: string;
    email: string;
    profile: { fullName: string; username: string } | null;
  };
}

interface AdminReportRow {
  id: string;
  targetType: "USER" | "ASSIGNMENT_REQUEST" | "JOB";
  reason: string;
  status: "OPEN" | "REVIEWED" | "DISMISSED";
  resolutionNote: string | null;
  createdAt: string;
  reporter: { email: string; profile: { fullName: string } | null };
  targetUser: { email: string; profile: { fullName: string } | null } | null;
  assignmentRequest: { id: string; title: string; status: string } | null;
  job: { id: string; jobStatus: string } | null;
  college: { name: string };
}

interface AdminAuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  reason: string | null;
  createdAt: string;
  adminUser: { email: string; profile: { fullName: string } | null };
}

export function AdminDashboardClient() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  // Users state
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUserDetail | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  // Jobs & Requests state
  const [jobSubView, setJobSubView] = useState<"jobs" | "requests">("jobs");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [jobSearch, setJobSearch] = useState("");
  const [jobs, setJobs] = useState<AdminJobRow[]>([]);
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const [selectedJobDetail, setSelectedJobDetail] = useState<Record<string, unknown> | null>(null);
  const [moderateTarget, setModerateTarget] = useState<AdminRequestRow | null>(null);
  const [moderateAction, setModerateAction] = useState<"CLOSE" | "REMOVE" | "RESTORE">("REMOVE");
  const [moderateReason, setModerateReason] = useState("");

  // Payments state
  const [paySubView, setPaySubView] = useState<"orders" | "webhooks" | "events">("orders");
  const [payModeFilter, setPayModeFilter] = useState("");
  const [payStatusFilter, setPayStatusFilter] = useState("");
  const [paySearch, setPaySearch] = useState("");
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [webhooks, setWebhooks] = useState<AdminWebhookRow[]>([]);
  const [paymentEvents, setPaymentEvents] = useState<AdminPaymentEventRow[]>([]);
  const [simulatingOrder, setSimulatingOrder] = useState<string | null>(null);

  // Disputes state
  const [disputeFilter, setDisputeFilter] = useState("");
  const [disputes, setDisputes] = useState<AdminDisputeRow[]>([]);
  const [resolveTarget, setResolveTarget] = useState<AdminDisputeRow | null>(null);
  const [resolveStatus, setResolveStatus] = useState<DisputeStatus>("RESOLVED_REFUND");
  const [resolveDecision, setResolveDecision] =
    useState<DisputeResolutionDecision>("REFUND_CLIENT");
  const [resolveNotes, setResolveNotes] = useState("");
  const [resolveAdminNotes, setResolveAdminNotes] = useState("");

  // Reports & Audit Logs state
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);
  const [sweepingReminders, setSweepingReminders] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<OverviewResponse>("/api/admin/platform/overview");
      setOverview(data);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Failed to load admin overview",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    const params = new URLSearchParams({ limit: "30" });
    if (userSearch.trim()) params.set("search", userSearch.trim());
    if (userStatusFilter === "REPORTED") {
      params.set("reportedOnly", "true");
    } else if (userStatusFilter) {
      params.set("accountStatus", userStatusFilter);
    }
    const res = await apiRequest<{ users: AdminUserRow[] }>(
      `/api/admin/platform/users?${params.toString()}`,
    );
    setUsers(res.users);
  }, [userSearch, userStatusFilter]);

  const loadJobsAndRequests = useCallback(async () => {
    const q = jobSearch.trim();
    if (jobSubView === "jobs") {
      const params = new URLSearchParams({ limit: "30", filter: jobFilter });
      if (q) params.set("search", q);
      const res = await apiRequest<{ jobs: AdminJobRow[] }>(
        `/api/admin/platform/jobs?${params.toString()}`,
      );
      setJobs(res.jobs);
    } else {
      const params = new URLSearchParams({ limit: "30" });
      if (q) params.set("search", q);
      const res = await apiRequest<{ requests: AdminRequestRow[] }>(
        `/api/admin/platform/assignments?${params.toString()}`,
      );
      setRequests(res.requests);
    }
  }, [jobFilter, jobSearch, jobSubView]);

  const loadPaymentsData = useCallback(async () => {
    if (paySubView === "orders") {
      const params = new URLSearchParams({ limit: "30" });
      if (payModeFilter) params.set("paymentMode", payModeFilter);
      if (payStatusFilter === "DISPUTED") {
        params.set("disputedOnly", "true");
      } else if (payStatusFilter) {
        params.set("status", payStatusFilter);
      }
      if (paySearch.trim()) params.set("search", paySearch.trim());
      const res = await apiRequest<{ orders: AdminPaymentRow[] }>(
        `/api/admin/platform/payments?${params.toString()}`,
      );
      setPayments(res.orders);
    } else if (paySubView === "webhooks") {
      const res = await apiRequest<{ webhooks: AdminWebhookRow[] }>(
        "/api/admin/platform/webhooks?limit=40",
      );
      setWebhooks(res.webhooks);
    } else {
      const params = new URLSearchParams({ limit: "50" });
      if (payModeFilter) params.set("paymentMode", payModeFilter);
      const res = await apiRequest<{ events: AdminPaymentEventRow[] }>(
        `/api/admin/platform/payment-events?${params.toString()}`,
      );
      setPaymentEvents(res.events);
    }
  }, [payModeFilter, paySearch, payStatusFilter, paySubView]);

  const loadDisputes = useCallback(async () => {
    const params = new URLSearchParams({ limit: "30" });
    if (disputeFilter) params.set("status", disputeFilter);
    const res = await apiRequest<{ disputes: AdminDisputeRow[] }>(
      `/api/admin/platform/disputes?${params.toString()}`,
    );
    setDisputes(res.disputes);
  }, [disputeFilter]);

  const loadReportsAndLogs = useCallback(async () => {
    const [repRes, logRes] = await Promise.all([
      apiRequest<{ reports: AdminReportRow[] }>("/api/admin/platform/reports?limit=30"),
      apiRequest<{ logs: AdminAuditLogRow[] }>("/api/admin/platform/audit-logs?limit=40"),
    ]);
    setReports(repRes.reports);
    setAuditLogs(logRes.logs);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOverview]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (tab === "users") void loadUsers();
      if (tab === "jobs") void loadJobsAndRequests();
      if (tab === "payments") void loadPaymentsData();
      if (tab === "disputes") void loadDisputes();
      if (tab === "reports") void loadReportsAndLogs();
    }, 0);
    return () => clearTimeout(timer);
  }, [tab, loadUsers, loadJobsAndRequests, loadPaymentsData, loadDisputes, loadReportsAndLogs]);

  async function handleInspectUser(userId: string) {
    try {
      const res = await apiRequest<{ user: AdminUserDetail }>(
        `/api/admin/platform/users/${encodeURIComponent(userId)}`,
      );
      setSelectedUserDetail(res.user);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not load user activity",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    }
  }

  async function handleToggleUserStatus(e: FormEvent) {
    e.preventDefault();
    if (!suspendTarget) return;
    const nextStatus = suspendTarget.accountStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    try {
      await apiRequest(`/api/admin/platform/users/${encodeURIComponent(suspendTarget.id)}/status`, {
        method: "PATCH",
        body: {
          accountStatus: nextStatus,
          reason: suspendReason.trim(),
        },
      });
      showToast({
        tone: "success",
        title: nextStatus === "SUSPENDED" ? "User suspended" : "User reactivated",
      });
      setSuspendTarget(null);
      setSuspendReason("");
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not update user status",
        description: error instanceof ApiClientError ? error.message : "Check reason length.",
      });
    }
  }

  async function handleInspectJob(jobId: string) {
    try {
      const res = await apiRequest<{ job: Record<string, unknown> }>(
        `/api/admin/platform/jobs/${encodeURIComponent(jobId)}`,
      );
      setSelectedJobDetail(res.job);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not load job details",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    }
  }

  async function handleModerateRequest(e: FormEvent) {
    e.preventDefault();
    if (!moderateTarget) return;
    try {
      await apiRequest(
        `/api/admin/platform/assignments/${encodeURIComponent(moderateTarget.id)}/moderate`,
        {
          method: "PATCH",
          body: {
            action: moderateAction,
            reason: moderateReason.trim(),
          },
        },
      );
      showToast({ tone: "success", title: `Listing ${moderateAction.toLowerCase()}d` });
      setModerateTarget(null);
      setModerateReason("");
      await Promise.all([loadJobsAndRequests(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Moderation action failed",
        description: error instanceof ApiClientError ? error.message : "Provide min 5 chars.",
      });
    }
  }

  async function handleAdminSimulateMock(orderId: string, action: string) {
    setSimulatingOrder(orderId);
    try {
      await apiRequest(`/api/admin/platform/payments/${encodeURIComponent(orderId)}/simulate`, {
        method: "POST",
        body: { action, reason: `Admin console demo trigger (${action})` },
      });
      showToast({
        tone: "success",
        title: `DEMO simulation applied: ${action}`,
        description: `Order ${orderId} updated.`,
      });
      await Promise.all([loadPaymentsData(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Simulation blocked",
        description: error instanceof ApiClientError ? error.message : "Could not simulate.",
      });
    } finally {
      setSimulatingOrder(null);
    }
  }

  async function handleResolveDispute(e: FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    try {
      await apiRequest(
        `/api/admin/platform/disputes/${encodeURIComponent(resolveTarget.id)}/resolve`,
        {
          method: "PATCH",
          body: {
            status: resolveStatus,
            decision: resolveDecision,
            resolutionNote: resolveNotes.trim(),
            ...(resolveAdminNotes.trim() ? { adminNotes: resolveAdminNotes.trim() } : {}),
          },
        },
      );
      showToast({ tone: "success", title: "Dispute updated and logged" });
      setResolveTarget(null);
      setResolveNotes("");
      setResolveAdminNotes("");
      await Promise.all([loadDisputes(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not resolve dispute",
        description: error instanceof ApiClientError ? error.message : "Check details.",
      });
    }
  }

  async function handleResolveReport(
    report: AdminReportRow,
    status: "REVIEWED" | "DISMISSED",
    removeListing = false,
  ) {
    try {
      await apiRequest(`/api/admin/platform/reports/${encodeURIComponent(report.id)}`, {
        method: "PATCH",
        body: {
          status,
          resolutionNote: removeListing
            ? "Report verified and listing removed by administrator"
            : `Marked ${status.toLowerCase()} by administrator`,
          removeAssignmentRequest: removeListing,
        },
      });
      showToast({ tone: "success", title: `Report ${status.toLowerCase()}` });
      await Promise.all([loadReportsAndLogs(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Failed to resolve report",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    }
  }

  async function handleRunDeadlineReminders() {
    setSweepingReminders(true);
    try {
      const res = await apiRequest<{ processedJobs: number; notificationsSent: number }>(
        "/api/admin/platform/notifications/deadline-reminders",
        { method: "POST" },
      );
      showToast({
        tone: "success",
        title: "Deadline reminder sweep complete",
        description: `Sent ${res.notificationsSent} reminders across ${res.processedJobs} jobs.`,
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Sweep failed",
        description: error instanceof ApiClientError ? error.message : "Try again.",
      });
    } finally {
      setSweepingReminders(false);
    }
  }

  const isMockActive = overview?.paymentEnvironment.paymentMode === "MOCK";

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="lime">Platform Admin Console</Badge>
            {overview && (
              <Badge tone={isMockActive ? "butter" : "sky"}>
                {isMockActive
                  ? "DEMO / SIMULATED PAYMENT MODE"
                  : "CASHFREE SANDBOX MODE (NO LIVE MONEY)"}
              </Badge>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
            CampusOS Operations & Governance
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Monitor students, assignments, payments, Easy Split payouts, disputes, and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={sweepingReminders}
            onClick={() => void handleRunDeadlineReminders()}
          >
            <Activity className="h-4 w-4" />
            Run 24h Deadline Reminders
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void loadOverview();
              if (tab === "users") void loadUsers();
              if (tab === "jobs") void loadJobsAndRequests();
              if (tab === "payments") void loadPaymentsData();
              if (tab === "disputes") void loadDisputes();
              if (tab === "reports") void loadReportsAndLogs();
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Tab navigation */}
      <div className="flex flex-wrap gap-2 rounded-full border border-[#E7E5E0] bg-white p-1.5">
        {(
          [
            { id: "overview", label: "Overview", icon: BarChart3 },
            { id: "users", label: "Users", icon: Users },
            { id: "jobs", label: "Jobs & Listings", icon: BriefcaseBusiness },
            { id: "payments", label: "Payments & Webhooks", icon: Wallet },
            {
              id: "disputes",
              label: `Disputes${overview?.kpis.openDisputes ? ` (${overview.kpis.openDisputes})` : ""}`,
              icon: Scale,
            },
            {
              id: "reports",
              label: `Reports & Audit${overview?.kpis.openReports ? ` (${overview.kpis.openReports})` : ""}`,
              icon: FileWarning,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#171717] text-white"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6">
          {loading || !overview ? (
            <Card className="p-8 text-center text-sm text-[#57534E]">
              Loading platform metrics...
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Registered / Active Students</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.totalUsers}{" "}
                    <span className="text-sm font-medium text-[#57534E]">
                      / {overview.kpis.activeUsers} active
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.suspendedUsers} suspended
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Requests & Bids</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.totalRequests}{" "}
                    <span className="text-sm font-medium text-[#57534E]">requests</span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.openRequests} open · {overview.kpis.totalBids} bids placed
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Marketplace Jobs</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.totalJobs}{" "}
                    <span className="text-sm font-medium text-[#57534E]">
                      ({overview.kpis.inProgressJobs} active)
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.completedJobs} completed · {overview.kpis.cancelledJobs}{" "}
                    cancelled · {overview.kpis.disputedJobs} disputed
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Combined Fee & Volume</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {formatInrFromPaise(overview.kpis.paymentVolumePaise)}
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    Fees: {formatInrFromPaise(overview.kpis.platformFeesPaise)} · Refunds:{" "}
                    {formatInrFromPaise(overview.kpis.refundTotalPaise)}
                  </p>
                </Card>
              </div>

              {/* Separated Mock vs Cashfree Sandbox summary */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="border-[#EAB308]/40 bg-[#FFFDF2] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FlaskConical className="h-4 w-4 text-[#854D0E]" />
                      <h2 className="text-sm font-semibold text-[#171717]">
                        DEMO / SIMULATED Financials (MOCK)
                      </h2>
                    </div>
                    <Badge tone="butter">Simulated Only</Badge>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[#78716C]">Volume</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(overview.financialsByMode.MOCK.paymentVolumePaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Platform Fees</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(overview.financialsByMode.MOCK.platformFeesPaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Pending Payouts</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(overview.financialsByMode.MOCK.pendingSettlementPaise)}{" "}
                        ({overview.financialsByMode.MOCK.pendingSettlementsCount})
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Settled / Refunds</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(overview.financialsByMode.MOCK.settledPaise)} /{" "}
                        {formatInrFromPaise(overview.financialsByMode.MOCK.refundTotalPaise)}
                      </p>
                    </div>
                  </div>
                </Card>

                <Card className="border-[#0284C7]/30 bg-[#F4FAFF] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IndianRupee className="h-4 w-4 text-[#0369A1]" />
                      <h2 className="text-sm font-semibold text-[#171717]">
                        Cashfree Sandbox Financials (SANDBOX)
                      </h2>
                    </div>
                    <Badge tone="sky">Sandbox Test API</Badge>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[#78716C]">Volume</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(
                          overview.financialsByMode.CASHFREE_SANDBOX.paymentVolumePaise,
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Platform Fees</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(
                          overview.financialsByMode.CASHFREE_SANDBOX.platformFeesPaise,
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Pending Payouts</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(
                          overview.financialsByMode.CASHFREE_SANDBOX.pendingSettlementPaise,
                        )}{" "}
                        ({overview.financialsByMode.CASHFREE_SANDBOX.pendingSettlementsCount})
                      </p>
                    </div>
                    <div>
                      <p className="text-[#78716C]">Settled / Refunds</p>
                      <p className="mt-0.5 font-semibold text-[#171717]">
                        {formatInrFromPaise(
                          overview.financialsByMode.CASHFREE_SANDBOX.settledPaise,
                        )}{" "}
                        /{" "}
                        {formatInrFromPaise(
                          overview.financialsByMode.CASHFREE_SANDBOX.refundTotalPaise,
                        )}
                      </p>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Charts */}
              <div className="grid gap-4 lg:grid-cols-2">
                <MiniBarChart
                  title="User Registrations (14d)"
                  subtitle="New student accounts created per day"
                  points={overview.charts.registrationsOverTime}
                  barColor="#DCEEFF"
                />
                <MiniBarChart
                  title="Assignment Requests (14d)"
                  subtitle="Requests posted per day"
                  points={overview.charts.requestsOverTime}
                  barColor="#E9DFFF"
                />
                <MiniBarChart
                  title="Completed Jobs (14d)"
                  subtitle="Client-approved deliveries per day"
                  points={overview.charts.completedJobsOverTime}
                  barColor="#C8F36A"
                />
                <PaymentVolumeChart points={overview.charts.paymentVolumeOverTime} />
              </div>

              <JobStatusDistributionCard points={overview.charts.jobStatusDistribution} />
            </>
          )}
        </div>
      )}

      {/* TAB 2: USERS */}
      {tab === "users" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search students by name, email, username, or college..."
                  className="pl-10"
                />
              </div>
              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="rounded-full border border-[#E7E5E0] bg-white px-4 py-2.5 text-sm text-[#171717]"
              >
                <option value="">All accounts</option>
                <option value="ACTIVE">Active only</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="REPORTED">Reported users</option>
              </select>
              <Button type="button" size="sm" onClick={() => void loadUsers()}>
                Apply
              </Button>
            </div>
          </Card>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E7E5E0] bg-[#FAFAF8] text-xs uppercase text-[#78716C]">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">College</th>
                  <th className="px-4 py-3">Activity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F3EF]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#FAFAF8]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#171717]">
                        {u.profile?.fullName ?? "Student"}{" "}
                        {u.platformRole === "PLATFORM_ADMIN" && (
                          <Badge tone="lavender">ADMIN</Badge>
                        )}
                      </p>
                      <p className="text-xs text-[#57534E]">
                        {u.email} {u.profile?.username ? `· @${u.profile.username}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#57534E]">
                      {u.memberships[0]?.college.shortName || u.memberships[0]?.college.name || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#57534E]">
                      {u._count.assignmentRequests} reqs · {u._count.bids} bids ·{" "}
                      {u._count.requesterAgreements + u._count.providerAgreements} jobs
                      {u.reportsCount > 0 && (
                        <span className="ml-1.5 font-semibold text-[#991B1B]">
                          · {u.reportsCount} report(s)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.accountStatus === "SUSPENDED" ? "coral" : "lime"}>
                        {u.accountStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleInspectUser(u.id)}
                        >
                          Inspect
                        </Button>
                        {u.platformRole !== "PLATFORM_ADMIN" && (
                          <Button
                            type="button"
                            size="sm"
                            variant={u.accountStatus === "SUSPENDED" ? "primary" : "danger"}
                            onClick={() => {
                              setSuspendTarget(u);
                              setSuspendReason("");
                            }}
                          >
                            {u.accountStatus === "SUSPENDED" ? "Reactivate" : "Suspend"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB 3: JOBS & REQUESTS */}
      {tab === "jobs" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={jobSubView === "jobs" ? "primary" : "secondary"}
                  onClick={() => setJobSubView("jobs")}
                >
                  Jobs Oversight
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={jobSubView === "requests" ? "primary" : "secondary"}
                  onClick={() => setJobSubView("requests")}
                >
                  Assignment Listings
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {jobSubView === "jobs" && (
                  <select
                    value={jobFilter}
                    onChange={(e) => setJobFilter(e.target.value)}
                    className="rounded-full border border-[#E7E5E0] bg-white px-3.5 py-2 text-xs font-medium"
                  >
                    <option value="ALL">All jobs</option>
                    <option value="OVERDUE">Overdue jobs</option>
                    <option value="DISPUTED">Disputed jobs</option>
                    <option value="CANCELLED">Cancelled jobs</option>
                    <option value="IN_PROGRESS">Active / In progress</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                )}
                <Input
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search title or email..."
                  className="w-48"
                />
                <Button type="button" size="sm" onClick={() => void loadJobsAndRequests()}>
                  Filter
                </Button>
              </div>
            </div>
          </Card>

          {jobSubView === "jobs" ? (
            <div className="space-y-3">
              {jobs.map((job) => (
                <Card key={job.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="sky">{job.jobStatus}</Badge>
                        <Badge tone={job.paymentState === "DISPUTED" ? "coral" : "lavender"}>
                          {job.paymentState}
                        </Badge>
                        {job.isOverdue && <Badge tone="coral">OVERDUE</Badge>}
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold text-[#171717]">
                        {job.assignmentRequest.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#57534E]">
                        Client: {job.requester.profile?.fullName ?? job.requester.email} → Maker:{" "}
                        {job.provider.profile?.fullName ?? job.provider.email} ·{" "}
                        {formatInrFromPaise(job.agreedPricePaise)} · Due{" "}
                        <LocalDateTime iso={job.agreedDeadline} />
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleInspectJob(job.id)}
                      >
                        Inspect Chat & Submissions
                      </Button>
                      <Link
                        href={`/jobs/${job.id}/pay`}
                        className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                      >
                        Payment <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone={r.status === "DELETED" ? "coral" : "lime"}>{r.status}</Badge>
                        <span className="text-xs text-[#78716C]">
                          {r.college.shortName ?? r.college.name}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-[#171717]">{r.title}</h3>
                      <p className="text-xs text-[#57534E]">
                        By {r.requester.profile?.fullName ?? r.requester.email} ·{" "}
                        {formatInrFromPaise(r.budgetPaise)} · {r._count.bids} bids ·{" "}
                        {r._count.moderationReports} reports
                      </p>
                      {r.moderationReason && (
                        <p className="mt-1 text-xs text-[#991B1B]">
                          Moderation note: {r.moderationReason}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {r.status !== "DELETED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setModerateTarget(r);
                            setModerateAction("REMOVE");
                            setModerateReason("");
                          }}
                        >
                          Remove Listing
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setModerateTarget(r);
                            setModerateAction("RESTORE");
                            setModerateReason("");
                          }}
                        >
                          Restore
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENTS & WEBHOOKS */}
      {tab === "payments" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={paySubView === "orders" ? "primary" : "secondary"}
                  onClick={() => setPaySubView("orders")}
                >
                  Orders & Payouts
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={paySubView === "webhooks" ? "primary" : "secondary"}
                  onClick={() => setPaySubView("webhooks")}
                >
                  Webhook Logs & Duplicates
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={paySubView === "events" ? "primary" : "secondary"}
                  onClick={() => setPaySubView("events")}
                >
                  Financial Event Timeline
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={payModeFilter}
                  onChange={(e) => setPayModeFilter(e.target.value)}
                  className="rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">All modes</option>
                  <option value="MOCK">MOCK (Demo)</option>
                  <option value="CASHFREE_SANDBOX">CASHFREE_SANDBOX</option>
                </select>
                {paySubView === "orders" && (
                  <>
                    <select
                      value={payStatusFilter}
                      onChange={(e) => setPayStatusFilter(e.target.value)}
                      className="rounded-full border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs"
                    >
                      <option value="">All statuses</option>
                      <option value="PAID">PAID</option>
                      <option value="FAILED">FAILED</option>
                      <option value="REFUNDED">REFUNDED</option>
                      <option value="DISPUTED">DISPUTED</option>
                    </select>
                    <Input
                      value={paySearch}
                      onChange={(e) => setPaySearch(e.target.value)}
                      placeholder="Order ID, email, vendor, UTR..."
                      className="w-44"
                    />
                  </>
                )}
                <Button type="button" size="sm" onClick={() => void loadPaymentsData()}>
                  Load
                </Button>
              </div>
            </div>
          </Card>

          {paySubView === "orders" && (
            <div className="space-y-3">
              {payments.map((o) => (
                <Card key={o.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={o.paymentMode === "MOCK" ? "butter" : "sky"}>
                          {o.paymentMode === "MOCK" ? "DEMO SIMULATED" : "CASHFREE SANDBOX"}
                        </Badge>
                        <Badge tone={o.status === "PAID" ? "lime" : "neutral"}>{o.status}</Badge>
                        <Badge tone={o.splitStatus === "SETTLED" ? "lime" : "lavender"}>
                          Split: {o.splitStatus}
                        </Badge>
                        {o.job.disputes.length > 0 && <Badge tone="coral">DISPUTED</Badge>}
                      </div>
                      <p className="text-sm font-semibold text-[#171717]">
                        {o.job.assignmentRequest.title} ·{" "}
                        <code className="text-xs">{o.orderId}</code>
                      </p>
                      <p className="text-xs text-[#57534E]">
                        Gross {formatInrFromPaise(o.grossAmountPaise)} · Fee{" "}
                        {formatInrFromPaise(o.platformFeePaise)} · Maker{" "}
                        {formatInrFromPaise(o.makerSharePaise)} · Refunded{" "}
                        {formatInrFromPaise(o.refundedAmountPaise)}
                      </p>
                      <p className="text-xs text-[#78716C]">
                        Payer: {o.payer.email} → Maker: {o.payee.email}
                        {o.cfOrderId ? ` · CF Order: ${o.cfOrderId}` : ""}
                        {o.splitSettlement?.vendorId
                          ? ` · Vendor: ${o.splitSettlement.vendorId}`
                          : ""}
                        {o.splitSettlement?.utr ? ` · UTR: ${o.splitSettlement.utr}` : ""}
                      </p>
                    </div>

                    {o.paymentMode === "MOCK" && isMockActive && (
                      <div className="flex flex-wrap gap-1.5">
                        {o.status !== "PAID" && o.status !== "REFUNDED" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              disabled={simulatingOrder === o.orderId}
                              onClick={() =>
                                void handleAdminSimulateMock(o.orderId, "PAYMENT_SUCCESS")
                              }
                            >
                              Demo Pay Success
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              disabled={simulatingOrder === o.orderId}
                              onClick={() =>
                                void handleAdminSimulateMock(o.orderId, "PAYMENT_FAILED")
                              }
                            >
                              Demo Pay Fail
                            </Button>
                          </>
                        )}
                        {o.status === "PAID" && o.splitStatus !== "SETTLED" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={simulatingOrder === o.orderId}
                              onClick={() =>
                                void handleAdminSimulateMock(o.orderId, "SETTLEMENT_SUCCESS")
                              }
                            >
                              Demo Settle Maker
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              disabled={simulatingOrder === o.orderId}
                              onClick={() =>
                                void handleAdminSimulateMock(o.orderId, "SETTLEMENT_FAILED")
                              }
                            >
                              Demo Settle Fail
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}

          {paySubView === "webhooks" && (
            <Card className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E7E5E0] bg-[#FAFAF8] uppercase text-[#78716C]">
                  <tr>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3">Order / Vendor</th>
                    <th className="px-4 py-3">Signature</th>
                    <th className="px-4 py-3">Duplicates</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F3EF]">
                  {webhooks.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3 font-medium text-[#171717]">
                        {w.eventType}
                        {w.processingError && <p className="text-[#991B1B]">{w.processingError}</p>}
                      </td>
                      <td className="px-4 py-3 text-[#57534E]">
                        {w.orderId ?? "—"} {w.vendorId ? `(${w.vendorId})` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={w.signatureVerified ? "lime" : "coral"}>
                          {w.signatureVerified ? "Verified" : "Invalid"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {w.isDuplicateAttempt ? (
                          <Badge tone="butter">Duplicate ({w.duplicateCount}x)</Badge>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#78716C]">
                        <LocalDateTime iso={w.createdAt} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {paySubView === "events" && (
            <div className="space-y-2">
              {paymentEvents.map((ev) => (
                <Card key={ev.id} className="p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={ev.paymentMode === "MOCK" ? "butter" : "sky"}>
                        {ev.paymentMode}
                      </Badge>
                      <Badge tone="neutral">{ev.eventType}</Badge>
                      <span className="font-semibold text-[#171717]">
                        {ev.job.assignmentRequest.title}
                      </span>
                    </div>
                    <LocalDateTime iso={ev.createdAt} />
                  </div>
                  <p className="mt-1 text-[#57534E]">{ev.message}</p>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: DISPUTES */}
      {tab === "disputes" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={disputeFilter}
                  onChange={(e) => setDisputeFilter(e.target.value)}
                  className="rounded-full border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium"
                >
                  <option value="">All disputes</option>
                  <option value="OPEN">Open</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="RESOLVED_REFUND">Resolved (Refund)</option>
                  <option value="RESOLVED_RELEASE">Resolved (Release)</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <Button type="button" size="sm" onClick={() => void loadDisputes()}>
                  Filter
                </Button>
              </div>
              <p className="text-xs text-[#57534E]">
                Resolving a dispute logs the audit decision without automatically moving live
                Cashfree funds.
              </p>
            </div>
          </Card>

          {disputes.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#57534E]">
              No disputes match the current filter.
            </Card>
          ) : (
            <div className="space-y-3">
              {disputes.map((d) => (
                <Card key={d.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            d.status === "OPEN" || d.status === "UNDER_REVIEW" ? "coral" : "lime"
                          }
                        >
                          {d.status}
                        </Badge>
                        {d.decision && <Badge tone="lavender">{d.decision}</Badge>}
                        {d.paymentOrder && (
                          <Badge tone={d.paymentOrder.paymentMode === "MOCK" ? "butter" : "sky"}>
                            {d.paymentOrder.orderId} · {d.paymentOrder.status}
                          </Badge>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-[#171717]">
                        {d.job.assignmentRequest.title} (
                        {formatInrFromPaise(d.job.agreedPricePaise)})
                      </h3>
                      <p className="text-xs text-[#57534E]">
                        Raised by{" "}
                        <strong>{d.raisedBy.profile?.fullName ?? d.raisedBy.email}</strong> against{" "}
                        <strong>{d.againstUser.profile?.fullName ?? d.againstUser.email}</strong> ·{" "}
                        <LocalDateTime iso={d.createdAt} />
                      </p>
                      <p className="rounded-xl border border-[#E7E5E0] bg-[#FAFAF8] p-3 text-sm text-[#171717]">
                        {d.reason}
                      </p>
                      {d.evidenceNotes && (
                        <p className="text-xs text-[#57534E]">Evidence: {d.evidenceNotes}</p>
                      )}
                      {d.resolutionNote && (
                        <p className="text-xs font-medium text-[#166534]">
                          Resolution: {d.resolutionNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setResolveTarget(d);
                          setResolveStatus(
                            d.status === "OPEN" ? "UNDER_REVIEW" : "RESOLVED_REFUND",
                          );
                          setResolveNotes(d.resolutionNote ?? "");
                          setResolveAdminNotes(d.adminNotes ?? "");
                        }}
                      >
                        Record Decision
                      </Button>
                      <Link
                        href={`/jobs/${d.jobId}`}
                        className="inline-flex items-center justify-center gap-1 rounded-full border border-[#E7E5E0] px-3 py-1.5 text-xs font-medium hover:bg-[#F4F3EF]"
                      >
                        View Job <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: REPORTS, AUDIT LOGS & CSV EXPORTS */}
      {tab === "reports" && (
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-[#171717]">CSV Data Exports</h2>
            <p className="mt-1 text-xs text-[#57534E]">
              Formula-injection sanitized CSV exports logged in Admin Audit History.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  "payments",
                  "settlements",
                  "refunds",
                  "disputes",
                  "jobs",
                  "users",
                  "audit-logs",
                ] as const
              ).map((type) => (
                <a
                  key={type}
                  href={`${publicEnv.NEXT_PUBLIC_API_URL}/api/admin/platform/export?type=${type}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-2 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#C8F36A]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export {type}
                </a>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-[#171717]">Moderation Reports</h2>
            <div className="mt-3 space-y-3">
              {reports.length === 0 ? (
                <p className="text-xs text-[#78716C]">No moderation reports submitted yet.</p>
              ) : (
                reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone={rep.status === "OPEN" ? "coral" : "lime"}>{rep.status}</Badge>
                        <Badge tone="neutral">{rep.targetType}</Badge>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#171717]">{rep.reason}</p>
                      <p className="text-xs text-[#57534E]">
                        Reporter: {rep.reporter.email}
                        {rep.assignmentRequest ? ` · Listing: ${rep.assignmentRequest.title}` : ""}
                        {rep.targetUser ? ` · Target: ${rep.targetUser.email}` : ""}
                      </p>
                    </div>
                    {rep.status === "OPEN" && (
                      <div className="flex flex-wrap gap-2">
                        {rep.assignmentRequest && (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => void handleResolveReport(rep, "REVIEWED", true)}
                          >
                            Remove Listing & Resolve
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleResolveReport(rep, "DISMISSED", false)}
                        >
                          Dismiss
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-[#171717]">Admin Action Audit Trail</h2>
            <div className="mt-3 space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F4F3EF] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#171717]">{log.action}</span> ·{" "}
                    <span className="text-[#57534E]">{log.summary}</span>
                    {log.reason && <span className="text-[#78716C]"> (Reason: {log.reason})</span>}
                  </div>
                  <div className="text-[#78716C]">
                    {log.adminUser.email} · <LocalDateTime iso={log.createdAt} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* User Detail Modal */}
      <Dialog
        open={Boolean(selectedUserDetail)}
        onClose={() => setSelectedUserDetail(null)}
        title={
          selectedUserDetail?.profile?.fullName ?? selectedUserDetail?.email ?? "Student Detail"
        }
      >
        {selectedUserDetail && (
          <div className="space-y-3 text-xs">
            <p className="text-[#57534E]">
              {selectedUserDetail.email} · {selectedUserDetail.accountStatus} ·{" "}
              {selectedUserDetail.platformRole}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Requests:</strong> {selectedUserDetail.assignmentRequests.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Bids:</strong> {selectedUserDetail.bids.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Jobs (Client/Maker):</strong>{" "}
                {selectedUserDetail.requesterAgreements.length} /{" "}
                {selectedUserDetail.providerAgreements.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Reviews received:</strong> {selectedUserDetail.reviewsReceived.length}
              </div>
            </div>
            <div>
              <p className="font-semibold text-[#171717]">Recent Job Activities</p>
              <div className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                {selectedUserDetail.jobActivities.map((act) => (
                  <div key={act.id} className="rounded-lg bg-[#FAFAF8] p-2">
                    {act.type}: {act.message ?? "—"}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* Suspend / Reactivate Modal */}
      <Dialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={
          suspendTarget?.accountStatus === "SUSPENDED"
            ? "Reactivate Student Account"
            : "Suspend Student Account"
        }
      >
        <form onSubmit={(e) => void handleToggleUserStatus(e)} className="space-y-4">
          <p className="text-xs text-[#57534E]">
            Target account: <strong>{suspendTarget?.email}</strong>
          </p>
          <FormField label="Audit reason" id="suspend-reason">
            <Textarea
              id="suspend-reason"
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Document why this account is being suspended or reactivated..."
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={suspendTarget?.accountStatus === "SUSPENDED" ? "primary" : "danger"}
            >
              Confirm Action
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Listing Moderation Modal */}
      <Dialog
        open={Boolean(moderateTarget)}
        onClose={() => setModerateTarget(null)}
        title={`Moderate Listing (${moderateAction})`}
      >
        <form onSubmit={(e) => void handleModerateRequest(e)} className="space-y-4">
          <p className="text-xs text-[#57534E]">
            Listing: <strong>{moderateTarget?.title}</strong>
          </p>
          <FormField label="Moderation reason" id="moderate-reason">
            <Textarea
              id="moderate-reason"
              rows={3}
              value={moderateReason}
              onChange={(e) => setModerateReason(e.target.value)}
              placeholder="Explain policy violation or restoration reason..."
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModerateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant={moderateAction === "REMOVE" ? "danger" : "primary"}>
              Confirm {moderateAction}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Job Details Modal */}
      <Dialog
        open={Boolean(selectedJobDetail)}
        onClose={() => setSelectedJobDetail(null)}
        title="Admin Job Inspection"
      >
        {selectedJobDetail && (
          <div className="max-h-96 space-y-3 overflow-y-auto text-xs">
            <pre className="whitespace-pre-wrap rounded-xl bg-[#FAFAF8] p-3 font-mono text-[11px] text-[#171717]">
              {JSON.stringify(
                {
                  id: selectedJobDetail.id,
                  jobStatus: selectedJobDetail.jobStatus,
                  paymentState: selectedJobDetail.paymentState,
                  submissionsCount: Array.isArray(selectedJobDetail.submissions)
                    ? selectedJobDetail.submissions.length
                    : 0,
                  recentChatMessages:
                    (
                      selectedJobDetail.conversation as {
                        messages?: Array<{ type: string; body: string | null; createdAt: string }>;
                      } | null
                    )?.messages?.slice(0, 6) ?? [],
                },
                null,
                2,
              )}
            </pre>
          </div>
        )}
      </Dialog>

      {/* Resolve Dispute Modal */}
      <Dialog
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title="Dispute Decision & Audit Record"
      >
        <form onSubmit={(e) => void handleResolveDispute(e)} className="space-y-4">
          <div className="rounded-xl border border-[#EAB308]/35 bg-[#FFFDF2] p-3 text-xs text-[#854D0E]">
            <ShieldAlert className="mr-1 inline h-3.5 w-3.5" />
            Recording a decision updates the dispute audit trail and job state. Real Cashfree
            refunds or splits must still be executed via the verified payment gateway controls.
          </div>
          <FormField label="Next Dispute Status" id="dispute-status">
            <select
              id="dispute-status"
              value={resolveStatus}
              onChange={(e) => setResolveStatus(e.target.value as DisputeStatus)}
              className="w-full rounded-2xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
            >
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="RESOLVED_REFUND">RESOLVED_REFUND</option>
              <option value="RESOLVED_RELEASE">RESOLVED_RELEASE</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </FormField>
          <FormField label="Resolution Decision" id="dispute-decision">
            <select
              id="dispute-decision"
              value={resolveDecision}
              onChange={(e) => setResolveDecision(e.target.value as DisputeResolutionDecision)}
              className="w-full rounded-2xl border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
            >
              <option value="NO_ACTION">NO_ACTION</option>
              <option value="REFUND_CLIENT">REFUND_CLIENT</option>
              <option value="RELEASE_TO_MAKER">RELEASE_TO_MAKER</option>
              <option value="PARTIAL_SPLIT">PARTIAL_SPLIT</option>
              <option value="REJECT_DISPUTE">REJECT_DISPUTE</option>
            </select>
          </FormField>
          <FormField label="Public Resolution Note (visible to participants)" id="dispute-note">
            <Textarea
              id="dispute-note"
              rows={3}
              value={resolveNotes}
              onChange={(e) => setResolveNotes(e.target.value)}
              placeholder="Explain the admin resolution clearly..."
              required
            />
          </FormField>
          <FormField label="Internal Admin Notes (optional)" id="dispute-admin-notes">
            <Textarea
              id="dispute-admin-notes"
              rows={2}
              value={resolveAdminNotes}
              onChange={(e) => setResolveAdminNotes(e.target.value)}
              placeholder="Internal notes for operations team..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">
              <CheckCircle2 className="h-4 w-4" />
              Save Resolution
            </Button>
          </div>
        </form>
      </Dialog>
    </main>
  );
}
