"use client";

import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  FileWarning,
  Info,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LocalDateTime } from "@/components/assignments/LocalDateTime";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type DisputeResolutionDecision,
  type DisputeStatus,
  type MonetisationConfigSummary,
  type PlanDefinitionItem,
} from "@/lib/api";
import { formatInrFromPaise } from "@/lib/assignments";
import { publicEnv } from "@/lib/env";
import {
  JobStatusDistributionCard,
  MiniBarChart,
  type DailyCountPoint,
  type JobDistributionPoint,
} from "./AdminCharts";

type AdminTab = "overview" | "users" | "jobs" | "disputes" | "monetisation" | "reports";

interface OverviewResponse {
  trustModel: {
    settlementType: string;
    platformEscrow: boolean;
    disclaimer: string;
  };
  monetisation: MonetisationConfigSummary;
  kpis: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    restrictedUsers: number;
    totalRequests: number;
    openRequests: number;
    totalBids: number;
    totalJobs: number;
    inProgressJobs: number;
    handoverScheduledJobs: number;
    awaitingConfirmationJobs: number;
    completedJobs: number;
    cancelledJobs: number;
    disputedJobs: number;
    openDisputes: number;
    resolvedDisputes: number;
    totalWarnings: number;
    totalNoShows: number;
    openReports: number;
  };
  charts: {
    registrationsOverTime: DailyCountPoint[];
    requestsOverTime: DailyCountPoint[];
    completedJobsOverTime: DailyCountPoint[];
    jobStatusDistribution: JobDistributionPoint[];
  };
}

interface AdminUserRow {
  id: string;
  email: string;
  accountStatus: "ACTIVE" | "SUSPENDED" | "DELETED";
  platformRole: "USER" | "PLATFORM_ADMIN";
  restrictedUntil: string | null;
  restrictionReason: string | null;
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
    warningsReceived: number;
    noShowRecords: number;
  };
}

interface AdminUserDetail {
  id: string;
  email: string;
  accountStatus: string;
  platformRole: string;
  restrictedUntil: string | null;
  restrictionReason: string | null;
  createdAt: string;
  profile: {
    fullName: string;
    username: string;
    bio: string | null;
    course: string | null;
    branch: string | null;
  } | null;
  assignmentRequests: Array<{ id: string; title: string; status: string }>;
  bids: Array<{ id: string; status: string }>;
  requesterAgreements: Array<{ id: string; jobStatus: string }>;
  providerAgreements: Array<{ id: string; jobStatus: string }>;
  reviewsReceived: Array<{ id: string }>;
  warningsReceived: Array<{
    id: string;
    reason: string;
    severity: string;
    createdAt: string;
  }>;
  noShowRecords: Array<{
    id: string;
    role: string;
    notes: string;
    createdAt: string;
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
  agreedPricePaise: number;
  agreedDeadline: string;
  handoverMethod: string | null;
  handoverLocation: string | null;
  isOverdue: boolean;
  assignmentRequest: { id: string; title: string; category: string; status: string };
  college: { id: string; name: string; shortName: string | null };
  requester: { id: string; email: string; profile: { fullName: string; username: string } | null };
  provider: { id: string; email: string; profile: { fullName: string; username: string } | null };
  _count: { submissions: number; disputes: number; handoverConfirmations: number };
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

interface AdminDisputeRow {
  id: string;
  jobId: string;
  raisedById: string;
  againstUserId: string;
  reasonCategory: string;
  status: DisputeStatus;
  decision: DisputeResolutionDecision | null;
  reason: string;
  evidenceNotes: string | null;
  respondentResponse: string | null;
  respondedAt: string | null;
  adminNotes: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  evidenceAttachments: Array<{
    id: string;
    originalFilename: string;
    downloadUrl: string;
  }>;
  job: {
    id: string;
    jobStatus: string;
    agreedPricePaise: number;
    handoverMethod: string | null;
    handoverLocation: string | null;
    assignmentRequest: { title: string };
    handoverConfirmations: Array<{
      id: string;
      userId: string;
      role: string;
      paymentMethod: string;
      handoverConfirmedAt: string;
    }>;
  };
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

interface AdminMonetisationDashboard {
  config: MonetisationConfigSummary & { updatedAt: string };
  plans: PlanDefinitionItem[];
  totalActiveUsers: number;
  subscriptionSummary: Array<{ planId: string; status: string; count: number }>;
}

export function AdminDashboardClient() {
  const { showToast } = useToast();
  const [nowMs] = useState(() => Date.now());
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  // Users
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUserDetail | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [restrictDays, setRestrictDays] = useState("");
  const [warningTarget, setWarningTarget] = useState<AdminUserRow | null>(null);
  const [warningReason, setWarningReason] = useState("");

  // Jobs & Requests
  const [jobSubView, setJobSubView] = useState<"jobs" | "requests">("jobs");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [jobSearch, setJobSearch] = useState("");
  const [jobs, setJobs] = useState<AdminJobRow[]>([]);
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const [selectedJobDetail, setSelectedJobDetail] = useState<Record<string, unknown> | null>(null);
  const [moderateTarget, setModerateTarget] = useState<AdminRequestRow | null>(null);
  const [moderateAction, setModerateAction] = useState<"CLOSE" | "REMOVE" | "RESTORE">("REMOVE");
  const [moderateReason, setModerateReason] = useState("");

  // Disputes
  const [disputeFilter, setDisputeFilter] = useState("");
  const [disputes, setDisputes] = useState<AdminDisputeRow[]>([]);
  const [resolveTarget, setResolveTarget] = useState<AdminDisputeRow | null>(null);
  const [resolveStatus, setResolveStatus] = useState<DisputeStatus>("RESOLVED");
  const [resolveDecision, setResolveDecision] = useState<DisputeResolutionDecision>("NO_FAULT");
  const [targetJobStatus, setTargetJobStatus] = useState("RESTORE_PRE_DISPUTE");
  const [resolveNotes, setResolveNotes] = useState("");
  const [resolveAdminNotes, setResolveAdminNotes] = useState("");
  const [disputeWarnUserId, setDisputeWarnUserId] = useState("");
  const [disputeNoShowUserId, setDisputeNoShowUserId] = useState("");
  const [disputeRestrictUserId, setDisputeRestrictUserId] = useState("");
  const [disputeRestrictDays, setDisputeRestrictDays] = useState("7");
  const [disputeSuspendUserId, setDisputeSuspendUserId] = useState("");

  // Monetisation Admin
  const [monetisationData, setMonetisationData] = useState<AdminMonetisationDashboard | null>(null);
  const [cfgClientFeeInr, setCfgClientFeeInr] = useState("");
  const [cfgMakerWeeklyInr, setCfgMakerWeeklyInr] = useState("");
  const [cfgNotes, setCfgNotes] = useState("");
  const [savingMonetisation, setSavingMonetisation] = useState(false);

  // Reports & Audit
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

  const loadDisputes = useCallback(async () => {
    const params = new URLSearchParams({ limit: "30" });
    if (disputeFilter) params.set("status", disputeFilter);
    const res = await apiRequest<{ disputes: AdminDisputeRow[] }>(
      `/api/admin/platform/disputes?${params.toString()}`,
    );
    setDisputes(res.disputes);
  }, [disputeFilter]);

  const loadMonetisation = useCallback(async () => {
    const res = await apiRequest<AdminMonetisationDashboard>("/api/admin/platform/monetisation");
    setMonetisationData(res);
    setCfgClientFeeInr(
      res.config.clientRequestFeePaise !== null
        ? String(res.config.clientRequestFeePaise / 100)
        : "",
    );
    setCfgMakerWeeklyInr(
      res.config.makerWeeklyPricePaise !== null
        ? String(res.config.makerWeeklyPricePaise / 100)
        : "",
    );
    setCfgNotes(res.config.notes ?? "");
  }, []);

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
      if (tab === "disputes") void loadDisputes();
      if (tab === "monetisation") void loadMonetisation();
      if (tab === "reports") void loadReportsAndLogs();
    }, 0);
    return () => clearTimeout(timer);
  }, [tab, loadUsers, loadJobsAndRequests, loadDisputes, loadMonetisation, loadReportsAndLogs]);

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
    const days = restrictDays.trim() ? Number(restrictDays) : undefined;
    const nextStatus =
      days !== undefined
        ? suspendTarget.accountStatus === "SUSPENDED"
          ? "SUSPENDED"
          : "ACTIVE"
        : suspendTarget.accountStatus === "SUSPENDED"
          ? "ACTIVE"
          : "SUSPENDED";
    try {
      await apiRequest(`/api/admin/platform/users/${encodeURIComponent(suspendTarget.id)}/status`, {
        method: "PATCH",
        body: {
          accountStatus: nextStatus,
          reason: suspendReason.trim(),
          ...(days ? { restrictDays: days } : {}),
        },
      });
      showToast({
        tone: "success",
        title: days ? `Restricted account for ${days} days` : `Account updated to ${nextStatus}`,
      });
      setSuspendTarget(null);
      setSuspendReason("");
      setRestrictDays("");
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not update account",
        description: error instanceof ApiClientError ? error.message : "Check reason length.",
      });
    }
  }

  async function handleIssueWarning(e: FormEvent) {
    e.preventDefault();
    if (!warningTarget) return;
    try {
      await apiRequest(
        `/api/admin/platform/users/${encodeURIComponent(warningTarget.id)}/warnings`,
        {
          method: "POST",
          body: {
            reason: warningReason.trim(),
            severity: "WARNING",
          },
        },
      );
      showToast({ tone: "success", title: "Warning issued and audited" });
      setWarningTarget(null);
      setWarningReason("");
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not issue warning",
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
          body: { action: moderateAction, reason: moderateReason.trim() },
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
            targetJobStatus,
            resolutionNote: resolveNotes.trim(),
            ...(resolveAdminNotes.trim() ? { adminNotes: resolveAdminNotes.trim() } : {}),
            ...(disputeWarnUserId ? { issueWarningForUserId: disputeWarnUserId } : {}),
            ...(disputeNoShowUserId ? { recordNoShowForUserId: disputeNoShowUserId } : {}),
            ...(disputeRestrictUserId
              ? {
                  restrictUserId: disputeRestrictUserId,
                  restrictDays: Number(disputeRestrictDays) || 7,
                }
              : {}),
            ...(disputeSuspendUserId ? { suspendUserId: disputeSuspendUserId } : {}),
          },
        },
      );
      showToast({ tone: "success", title: "Dispute resolution recorded & audited" });
      setResolveTarget(null);
      setResolveNotes("");
      setResolveAdminNotes("");
      setDisputeWarnUserId("");
      setDisputeNoShowUserId("");
      setDisputeRestrictUserId("");
      setDisputeSuspendUserId("");
      await Promise.all([loadDisputes(), loadOverview()]);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not resolve dispute",
        description: error instanceof ApiClientError ? error.message : "Check details.",
      });
    }
  }

  async function handleSaveMonetisation(e: FormEvent) {
    e.preventDefault();
    setSavingMonetisation(true);
    try {
      const clientFeePaise = cfgClientFeeInr.trim()
        ? Math.round(Number(cfgClientFeeInr) * 100)
        : null;
      const makerWeeklyPaise = cfgMakerWeeklyInr.trim()
        ? Math.round(Number(cfgMakerWeeklyInr) * 100)
        : null;
      await apiRequest("/api/admin/platform/monetisation/config", {
        method: "PATCH",
        body: {
          launchModeEnabled: false,
          clientRequestFeePaise: clientFeePaise,
          makerWeeklyPricePaise: makerWeeklyPaise,
          notes: cfgNotes.trim() || null,
        },
      });
      await loadMonetisation();
      showToast({
        tone: "success",
        title: "Monetisation configuration saved",
        description: "Free Launch remains active while paid collection stays disabled.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not save monetisation settings",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setSavingMonetisation(false);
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

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="lime">Platform Admin Console</Badge>
            <Badge tone="sky">Direct UPI / Cash Handover Model</Badge>
            <Badge tone="butter">
              {(overview?.monetisation.freeLaunchActive ?? true)
                ? "FREE LAUNCH ACTIVE (₹0)"
                : "MONETISATION ENABLED"}
            </Badge>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
            CampusOS Trust, Accountability &amp; Governance
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Monitor students, agreements, handovers, disputes, warnings, no-shows, and plan configs.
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
              if (tab === "disputes") void loadDisputes();
              if (tab === "monetisation") void loadMonetisation();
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
            { id: "users", label: "Users & Sanctions", icon: Users },
            { id: "jobs", label: "Jobs & Listings", icon: BriefcaseBusiness },
            {
              id: "disputes",
              label: `Disputes${overview?.kpis.openDisputes ? ` (${overview.kpis.openDisputes})` : ""}`,
              icon: Scale,
            },
            { id: "monetisation", label: "Monetisation & Plans", icon: Coins },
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
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7E5E0] bg-[#DCEEFF]/40 p-4 text-xs text-[#171717]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
                <p>{overview.trustModel.disclaimer}</p>
              </div>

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
                    {overview.kpis.restrictedUsers} restricted · {overview.kpis.suspendedUsers}{" "}
                    suspended
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Requests &amp; Bids</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.totalRequests}{" "}
                    <span className="text-sm font-medium text-[#57534E]">requests</span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.openRequests} open · {overview.kpis.totalBids} bids placed
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Handovers &amp; Completions</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.completedJobs}{" "}
                    <span className="text-sm font-medium text-[#57534E]">
                      / {overview.kpis.totalJobs} jobs
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.handoverScheduledJobs} scheduled ·{" "}
                    {overview.kpis.awaitingConfirmationJobs} awaiting mutual confirm
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-xs font-medium text-[#78716C]">Disputes &amp; Sanctions</p>
                  <p className="mt-1 text-2xl font-bold text-[#171717]">
                    {overview.kpis.openDisputes}{" "}
                    <span className="text-sm font-medium text-[#57534E]">open disputes</span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {overview.kpis.totalWarnings} warnings · {overview.kpis.totalNoShows} verified
                    no-shows
                  </p>
                </Card>
              </div>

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
                  title="Mutually Completed Jobs (14d)"
                  subtitle="Jobs confirmed by both client and maker"
                  points={overview.charts.completedJobsOverTime}
                  barColor="#C8F36A"
                />
                <JobStatusDistributionCard points={overview.charts.jobStatusDistribution} />
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: USERS */}
      {tab === "users" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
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
                  <th className="px-4 py-3">Activity &amp; Record</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F3EF]">
                {users.map((u) => {
                  const isRestricted =
                    Boolean(u.restrictedUntil) && new Date(u.restrictedUntil!).getTime() > nowMs;
                  return (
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
                        {u._count.assignmentRequests} reqs · {u._count.bids} bids ·{" "}
                        {u._count.warningsReceived} warn · {u._count.noShowRecords} no-shows
                        {u.reportsCount > 0 && (
                          <span className="ml-1.5 font-semibold text-[#991B1B]">
                            · {u.reportsCount} report(s)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={u.accountStatus === "SUSPENDED" ? "coral" : "lime"}>
                            {u.accountStatus}
                          </Badge>
                          {isRestricted && <Badge tone="butter">RESTRICTED</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleInspectUser(u.id)}
                          >
                            Inspect
                          </Button>
                          {u.platformRole !== "PLATFORM_ADMIN" && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setWarningTarget(u);
                                  setWarningReason("");
                                }}
                              >
                                Warn
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={u.accountStatus === "SUSPENDED" ? "primary" : "danger"}
                                onClick={() => {
                                  setSuspendTarget(u);
                                  setSuspendReason("");
                                  setRestrictDays("");
                                }}
                              >
                                {u.accountStatus === "SUSPENDED"
                                  ? "Reactivate"
                                  : "Restrict / Suspend"}
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
                        {job.handoverMethod && (
                          <Badge tone="lavender">Handover: {job.handoverMethod}</Badge>
                        )}
                        <Badge tone="neutral">
                          {job._count.handoverConfirmations}/2 confirmations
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
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleInspectJob(job.id)}
                    >
                      Inspect Agreement, Chat &amp; Confirmations
                    </Button>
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

      {/* TAB 4: DISPUTES & ACCOUNTABILITY */}
      {tab === "disputes" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={disputeFilter}
                  onChange={(e) => setDisputeFilter(e.target.value)}
                  className="rounded-full border border-[#E7E5E0] bg-white px-4 py-2 text-xs font-medium"
                >
                  <option value="">All disputes</option>
                  <option value="OPEN">Open</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="DISMISSED">Dismissed</option>
                </select>
                <Button type="button" size="sm" onClick={() => void loadDisputes()}>
                  Filter
                </Button>
              </div>
              <p className="text-xs text-[#57534E]">
                Offline UPI/cash transfers are self-reported and cannot be independently verified by
                admins. Raising a dispute does not auto-assign guilt.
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
                    <div className="space-y-2 flex-1 min-w-[260px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            d.status === "OPEN" || d.status === "UNDER_REVIEW" ? "coral" : "lime"
                          }
                        >
                          {d.status}
                        </Badge>
                        <Badge tone="neutral">{d.reasonCategory.replaceAll("_", " ")}</Badge>
                        {d.decision && <Badge tone="lavender">{d.decision}</Badge>}
                        <Badge tone="sky">
                          Confirmations: {d.job.handoverConfirmations.length}/2
                        </Badge>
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
                      {d.respondentResponse && (
                        <p className="rounded-xl border border-[#E7E5E0] bg-white p-3 text-xs text-[#171717]">
                          <strong>Counterparty response:</strong> {d.respondentResponse}
                        </p>
                      )}
                      {d.evidenceAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {d.evidenceAttachments.map((att) => (
                            <a
                              key={att.id}
                              href={`${publicEnv.NEXT_PUBLIC_API_URL}${att.downloadUrl}?download=1`}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-white px-3 py-1 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                            >
                              <Download className="h-3 w-3" />
                              {att.originalFilename}
                            </a>
                          ))}
                        </div>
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
                          setResolveStatus(d.status === "OPEN" ? "UNDER_REVIEW" : "RESOLVED");
                          setResolveDecision("NO_FAULT");
                          setResolveNotes(d.resolutionNote ?? "");
                          setResolveAdminNotes(d.adminNotes ?? "");
                          setDisputeWarnUserId("");
                          setDisputeNoShowUserId("");
                          setDisputeRestrictUserId("");
                          setDisputeSuspendUserId("");
                        }}
                      >
                        Review &amp; Resolve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleInspectJob(d.jobId)}
                      >
                        Inspect Messages &amp; History
                      </Button>
                      <Link
                        href={`/jobs/${d.jobId}`}
                        className="inline-flex items-center justify-center gap-1 rounded-full border border-[#E7E5E0] px-3 py-1.5 text-xs font-medium hover:bg-[#F4F3EF]"
                      >
                        Job Page <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: MONETISATION & PLANS */}
      {tab === "monetisation" && (
        <div className="space-y-4">
          {!monetisationData ? (
            <Card className="p-8 text-center text-sm text-[#57534E]">
              Loading monetisation configuration...
            </Card>
          ) : (
            <>
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-[#171717]">
                      Launch Mode &amp; Future Pricing Configuration
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Paid features remain disabled during Free Launch. Configure the optional
                      future client request fee and Maker Weekly price for rollout when ready.
                    </p>
                  </div>
                  <Badge tone={monetisationData.config.freeLaunchActive ? "lime" : "coral"}>
                    {monetisationData.config.freeLaunchActive
                      ? "FREE LAUNCH ACTIVE (PAID DISABLED)"
                      : "PAID MODE ACTIVE"}
                  </Badge>
                </div>

                <form onSubmit={(e) => void handleSaveMonetisation(e)} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="mon-client-fee"
                      label="Future Client Per-Request Fee (INR, optional)"
                      helperText="Leave empty while pricing is Price TBD (currently ₹0 during Free Launch)"
                    >
                      <Input
                        id="mon-client-fee"
                        type="number"
                        min={0}
                        step="1"
                        value={cfgClientFeeInr}
                        onChange={(e) => setCfgClientFeeInr(e.target.value)}
                        placeholder="Not set yet (TBD)"
                      />
                    </FormField>

                    <FormField
                      id="mon-maker-weekly"
                      label="Future Maker Weekly Membership Price (INR, optional)"
                      helperText="Leave empty while final weekly pricing is undecided."
                    >
                      <Input
                        id="mon-maker-weekly"
                        type="number"
                        min={1}
                        step="1"
                        value={cfgMakerWeeklyInr}
                        onChange={(e) => setCfgMakerWeeklyInr(e.target.value)}
                        placeholder="Not set yet"
                      />
                    </FormField>
                  </div>

                  <FormField id="mon-notes" label="Launch notes">
                    <Input
                      id="mon-notes"
                      value={cfgNotes}
                      onChange={(e) => setCfgNotes(e.target.value)}
                    />
                  </FormField>

                  <div className="flex justify-end">
                    <Button type="submit" variant="lime" loading={savingMonetisation}>
                      Save Configuration (Keep Free Launch Active)
                    </Button>
                  </div>
                </form>
              </Card>

              <div className="grid gap-3 sm:grid-cols-2">
                {monetisationData.plans.map((p) => {
                  const activeCount =
                    monetisationData.subscriptionSummary.find(
                      (s) => s.planId === p.id && s.status === "ACTIVE",
                    )?.count ?? 0;
                  return (
                    <Card key={p.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#171717]">{p.name}</span>
                        <Badge tone={p.isActive ? "lime" : "neutral"}>
                          {p.isActive ? "Active" : "Defined · Disabled"}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#57534E]">{p.description}</p>
                      <p className="text-xs font-medium text-[#171717]">
                        Price:{" "}
                        {p.pricePaise === null
                          ? "TBD"
                          : p.pricePaise === 0
                            ? "₹0"
                            : formatInrFromPaise(p.pricePaise)}{" "}
                        · Active members: {activeCount}
                      </p>
                    </Card>
                  );
                })}
              </div>
            </>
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
              {(["disputes", "warnings", "no-shows", "jobs", "users", "audit-logs"] as const).map(
                (type) => (
                  <a
                    key={type}
                    href={`${publicEnv.NEXT_PUBLIC_API_URL}/api/admin/platform/export?type=${type}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-2 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#C8F36A]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export {type}
                  </a>
                ),
              )}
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
                            Remove Listing &amp; Resolve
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
          <div className="max-h-96 space-y-3 overflow-y-auto text-xs">
            <p className="text-[#57534E]">
              {selectedUserDetail.email} · {selectedUserDetail.accountStatus} ·{" "}
              {selectedUserDetail.platformRole}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Requests / Bids:</strong> {selectedUserDetail.assignmentRequests.length} /{" "}
                {selectedUserDetail.bids.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Jobs (Client/Maker):</strong>{" "}
                {selectedUserDetail.requesterAgreements.length} /{" "}
                {selectedUserDetail.providerAgreements.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Warnings:</strong> {selectedUserDetail.warningsReceived.length}
              </div>
              <div className="rounded-xl bg-[#FAFAF8] p-2.5">
                <strong>Verified No-Shows:</strong> {selectedUserDetail.noShowRecords.length}
              </div>
            </div>
            {selectedUserDetail.warningsReceived.length > 0 && (
              <div>
                <p className="font-semibold text-[#171717]">Warnings</p>
                <div className="mt-1 space-y-1">
                  {selectedUserDetail.warningsReceived.map((w) => (
                    <div key={w.id} className="rounded-lg bg-[#FFF8DB] p-2">
                      [{w.severity}] {w.reason}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {selectedUserDetail.noShowRecords.length > 0 && (
              <div>
                <p className="font-semibold text-[#171717]">No-Show Records</p>
                <div className="mt-1 space-y-1">
                  {selectedUserDetail.noShowRecords.map((n) => (
                    <div key={n.id} className="rounded-lg bg-[#FFE7E7] p-2">
                      [{n.role}] {n.notes}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Suspend / Restrict Modal */}
      <Dialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={
          suspendTarget?.accountStatus === "SUSPENDED"
            ? "Reactivate Student Account"
            : "Restrict or Suspend Account"
        }
      >
        <form onSubmit={(e) => void handleToggleUserStatus(e)} className="space-y-4">
          <p className="text-xs text-[#57534E]">
            Target account: <strong>{suspendTarget?.email}</strong>
          </p>
          {suspendTarget?.accountStatus !== "SUSPENDED" && (
            <FormField
              label="Temporary restriction days (leave blank to suspend account)"
              id="restrict-days"
            >
              <Input
                id="restrict-days"
                type="number"
                min={1}
                max={90}
                value={restrictDays}
                onChange={(e) => setRestrictDays(e.target.value)}
                placeholder="e.g. 7 days (optional)"
              />
            </FormField>
          )}
          <FormField label="Audit reason" id="suspend-reason">
            <Textarea
              id="suspend-reason"
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Document why this action is being recorded..."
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

      {/* Issue Warning Modal */}
      <Dialog
        open={Boolean(warningTarget)}
        onClose={() => setWarningTarget(null)}
        title="Issue Account Warning"
      >
        <form onSubmit={(e) => void handleIssueWarning(e)} className="space-y-4">
          <p className="text-xs text-[#57534E]">
            Warning for: <strong>{warningTarget?.email}</strong>
          </p>
          <FormField label="Warning message" id="warn-reason">
            <Textarea
              id="warn-reason"
              rows={3}
              value={warningReason}
              onChange={(e) => setWarningReason(e.target.value)}
              placeholder="Describe the verified policy or handover issue (min 5 characters)..."
              minLength={5}
              maxLength={600}
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWarningTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Issue Warning</Button>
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
        title="Admin Job & Chat Inspection"
      >
        {selectedJobDetail && (
          <div className="max-h-96 space-y-3 overflow-y-auto text-xs">
            <pre className="whitespace-pre-wrap rounded-xl bg-[#FAFAF8] p-3 font-mono text-[11px] text-[#171717]">
              {JSON.stringify(
                {
                  id: selectedJobDetail.id,
                  jobStatus: selectedJobDetail.jobStatus,
                  agreedPricePaise: selectedJobDetail.agreedPricePaise,
                  handoverMethod: selectedJobDetail.handoverMethod,
                  handoverLocation: selectedJobDetail.handoverLocation,
                  handoverConfirmations: selectedJobDetail.handoverConfirmations,
                  amendments: selectedJobDetail.amendments,
                  recentChatMessages:
                    (
                      selectedJobDetail.conversation as {
                        messages?: Array<{ type: string; body: string | null; createdAt: string }>;
                      } | null
                    )?.messages?.slice(0, 10) ?? [],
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
        title="Dispute Review, Resolution & Sanctions"
      >
        {resolveTarget && (
          <form
            onSubmit={(e) => void handleResolveDispute(e)}
            className="max-h-[75vh] space-y-3.5 overflow-y-auto pr-1"
          >
            <div className="rounded-xl border border-[#EAB308]/35 bg-[#FFFDF2] p-3 text-xs text-[#854D0E]">
              <ShieldAlert className="mr-1 inline h-3.5 w-3.5" />
              Offline UPI/cash payments are self-reported and cannot be verified by admins. Record
              fair decisions based on messages, submission history, and handover confirmations.
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Next Dispute Status" id="dispute-status">
                <Select
                  id="dispute-status"
                  value={resolveStatus}
                  onChange={(e) => setResolveStatus(e.target.value as DisputeStatus)}
                >
                  <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="DISMISSED">DISMISSED</option>
                </Select>
              </FormField>
              <FormField label="Resolution Decision" id="dispute-decision">
                <Select
                  id="dispute-decision"
                  value={resolveDecision}
                  onChange={(e) => setResolveDecision(e.target.value as DisputeResolutionDecision)}
                >
                  <option value="NO_FAULT">NO_FAULT</option>
                  <option value="MAKER_AT_FAULT">MAKER_AT_FAULT</option>
                  <option value="CLIENT_AT_FAULT">CLIENT_AT_FAULT</option>
                  <option value="MUTUAL_SETTLEMENT">MUTUAL_SETTLEMENT</option>
                  <option value="JOB_CANCELLED">JOB_CANCELLED</option>
                  <option value="DISMISSED">DISMISSED</option>
                </Select>
              </FormField>
            </div>

            <FormField
              label="Job Status Outcome (if resolving/dismissing)"
              id="dispute-job-outcome"
            >
              <Select
                id="dispute-job-outcome"
                value={targetJobStatus}
                onChange={(e) => setTargetJobStatus(e.target.value)}
              >
                <option value="RESTORE_PRE_DISPUTE">Restore pre-dispute status</option>
                <option value="CANCELLED">Mark job CANCELLED</option>
                <option value="COMPLETED">Mark job COMPLETED</option>
                <option value="HANDOVER_SCHEDULED">Return to HANDOVER_SCHEDULED</option>
                <option value="IN_PROGRESS">Return to IN_PROGRESS</option>
              </Select>
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Issue warning to (optional)" id="dispute-warn-user">
                <Select
                  id="dispute-warn-user"
                  value={disputeWarnUserId}
                  onChange={(e) => setDisputeWarnUserId(e.target.value)}
                >
                  <option value="">None</option>
                  <option value={resolveTarget.raisedById}>
                    {resolveTarget.raisedBy.profile?.fullName ?? resolveTarget.raisedBy.email}
                  </option>
                  <option value={resolveTarget.againstUserId}>
                    {resolveTarget.againstUser.profile?.fullName ?? resolveTarget.againstUser.email}
                  </option>
                </Select>
              </FormField>

              <FormField label="Record verified no-show for (optional)" id="dispute-noshow-user">
                <Select
                  id="dispute-noshow-user"
                  value={disputeNoShowUserId}
                  onChange={(e) => setDisputeNoShowUserId(e.target.value)}
                >
                  <option value="">None</option>
                  <option value={resolveTarget.raisedById}>
                    {resolveTarget.raisedBy.profile?.fullName ?? resolveTarget.raisedBy.email}
                  </option>
                  <option value={resolveTarget.againstUserId}>
                    {resolveTarget.againstUser.profile?.fullName ?? resolveTarget.againstUser.email}
                  </option>
                </Select>
              </FormField>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Temporarily restrict user (optional)" id="dispute-restrict-user">
                <Select
                  id="dispute-restrict-user"
                  value={disputeRestrictUserId}
                  onChange={(e) => setDisputeRestrictUserId(e.target.value)}
                >
                  <option value="">None</option>
                  <option value={resolveTarget.raisedById}>
                    {resolveTarget.raisedBy.profile?.fullName ?? resolveTarget.raisedBy.email}
                  </option>
                  <option value={resolveTarget.againstUserId}>
                    {resolveTarget.againstUser.profile?.fullName ?? resolveTarget.againstUser.email}
                  </option>
                </Select>
              </FormField>

              <FormField label="Restriction days" id="dispute-restrict-days">
                <Input
                  id="dispute-restrict-days"
                  type="number"
                  min={1}
                  max={90}
                  value={disputeRestrictDays}
                  onChange={(e) => setDisputeRestrictDays(e.target.value)}
                  disabled={!disputeRestrictUserId}
                />
              </FormField>
            </div>

            <FormField label="Suspend user account (optional)" id="dispute-suspend-user">
              <Select
                id="dispute-suspend-user"
                value={disputeSuspendUserId}
                onChange={(e) => setDisputeSuspendUserId(e.target.value)}
              >
                <option value="">None</option>
                <option value={resolveTarget.raisedById}>
                  {resolveTarget.raisedBy.profile?.fullName ?? resolveTarget.raisedBy.email}
                </option>
                <option value={resolveTarget.againstUserId}>
                  {resolveTarget.againstUser.profile?.fullName ?? resolveTarget.againstUser.email}
                </option>
              </Select>
            </FormField>

            <FormField label="Public Resolution Note (visible to participants)" id="dispute-note">
              <Textarea
                id="dispute-note"
                rows={3}
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                placeholder="Explain the admin decision clearly..."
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
                Save Decision
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
