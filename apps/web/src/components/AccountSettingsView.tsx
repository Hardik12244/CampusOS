"use client";

import {
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Mail,
  PlusCircle,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CollegeSelector } from "@/components/CollegeSelector";
import { SettingsTabs } from "@/components/SettingsTabs";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type CollegeSummary,
  type EmailDeliveryInfo,
  type MembershipItem,
  type MyMonetisationResponse,
} from "@/lib/api";

interface BlockedUserItem {
  id: string;
  blockedUserId: string;
  reason: string | null;
  createdAt: string;
  blockedUser: {
    profile: {
      fullName: string;
      username: string;
      profileImageUrl: string | null;
    } | null;
  };
}

export function AccountSettingsView({ initialAuth }: { initialAuth: AuthSessionData }) {
  const router = useRouter();
  const { auth, setAuth, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const currentAuth = auth ?? initialAuth;

  const [resendingEmail, setResendingEmail] = useState(false);

  const [addCollegeOpen, setAddCollegeOpen] = useState(false);
  const [pickedCollege, setPickedCollege] = useState<CollegeSummary | null>(null);
  const [addingCollege, setAddingCollege] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [nowMs] = useState(() => Date.now());
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [monetisation, setMonetisation] = useState<MyMonetisationResponse | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      apiRequest<MyMonetisationResponse>("/api/monetisation/me"),
      apiRequest<{ blocks: BlockedUserItem[] }>("/api/profiles/me/blocked"),
    ]).then(([monRes, blkRes]) => {
      if (cancelled) return;
      if (monRes.status === "fulfilled") setMonetisation(monRes.value);
      if (blkRes.status === "fulfilled") setBlockedUsers(blkRes.value.blocks);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleUnblockUser(username: string) {
    try {
      await apiRequest(`/api/profiles/${encodeURIComponent(username)}/block`, {
        method: "DELETE",
      });
      setBlockedUsers((prev) =>
        prev.filter((item) => item.blockedUser.profile?.username !== username),
      );
      showToast({ tone: "info", title: `Unblocked @${username}` });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not unblock user",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    }
  }

  async function handleResendVerification() {
    setResendingEmail(true);
    try {
      const data = await apiRequest<{ message: string; emailDelivery: EmailDeliveryInfo }>(
        "/api/auth/resend-verification",
        { method: "POST" },
      );
      showToast({
        tone: data.emailDelivery.delivered ? "success" : "info",
        title: data.emailDelivery.delivered
          ? "Verification email sent"
          : "Development link generated",
        description: data.emailDelivery.delivered
          ? "Check your inbox."
          : "Inspect the API console output for the verification URL.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Failed to send verification",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setResendingEmail(false);
    }
  }

  async function handleAddCollege() {
    if (!pickedCollege) return;
    setAddingCollege(true);
    const hasExistingMembership = currentAuth.memberships.length > 0;
    try {
      await apiRequest<{ membership: MembershipItem }>(
        hasExistingMembership ? "/api/colleges/change" : "/api/colleges/select",
        {
          method: "POST",
          body: { collegeId: pickedCollege.id },
        },
      );
      await refreshAuth();
      setAddCollegeOpen(false);
      setPickedCollege(null);
      showToast({
        tone: "success",
        title: hasExistingMembership ? "College updated" : "College selected",
        description: `${pickedCollege.name} is now your active campus on CampusOS.`,
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not select college",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setAddingCollege(false);
    }
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError(null);
    setChangingPassword(true);

    try {
      const data = await apiRequest<{ message: string }>("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      showToast({
        tone: "success",
        title: "Password updated",
        description: data.message,
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setPasswordError(error.details?.[0]?.message ?? error.message);
      } else {
        setPasswordError("Could not update password.");
      }
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleLogoutAll() {
    setLoggingOutAll(true);
    try {
      await apiRequest("/api/auth/logout-all", { method: "POST" });
      setAuth(null);
      setLogoutAllOpen(false);
      showToast({
        tone: "info",
        title: "Signed out of all devices",
      });
      router.push("/login");
      router.refresh();
    } catch (error) {
      showToast({
        tone: "error",
        title: "Action failed",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setLoggingOutAll(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#171717]">Settings</h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Manage your email, campus membership, and account security.
          </p>
        </div>

        <SettingsTabs />

        {currentAuth.user.restrictedUntil &&
          new Date(currentAuth.user.restrictedUntil).getTime() > nowMs && (
            <Card tone="coral" padding="lg">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#7F1D1D]" />
                <div>
                  <h2 className="text-base font-semibold text-[#171717]">
                    Temporary Account Restriction Active
                  </h2>
                  <p className="mt-1 text-sm text-[#5B1313]">
                    Posting new requests and submitting bids are restricted until{" "}
                    {new Date(currentAuth.user.restrictedUntil).toLocaleDateString()}.
                    {currentAuth.user.restrictionReason
                      ? ` Reason: ${currentAuth.user.restrictionReason}`
                      : ""}
                  </p>
                </div>
              </div>
            </Card>
          )}

        {/* Current Plan & Membership */}
        <Card padding="lg">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#171717]" />
                <h2 className="text-lg font-semibold text-[#171717]">Plans & Membership</h2>
                <Badge tone="lime">
                  {(monetisation?.config.freeLaunchActive ?? true)
                    ? "Free Launch Active"
                    : "Paid Plans Active"}
                </Badge>
              </div>
              <p className="text-xs text-[#78716C]">
                Client requests and maker bids are free during initial launch. Paid upgrades remain
                disabled until launch monetisation is turned on.
              </p>
            </div>
            <Link href="/pricing">
              <Button variant="secondary" size="sm">
                View all plans
              </Button>
            </Link>
          </div>

          {monetisation && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                    Client Plan
                  </span>
                  <Badge tone="lime">
                    {monetisation.activeClientSubscription?.status ?? "ACTIVE"}
                  </Badge>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#171717]">
                  {monetisation.activeClientSubscription?.plan.name ?? "Client Free Launch Plan"}
                </p>
                <p className="mt-1 text-xs text-[#57534E]">
                  Current request fee: ₹
                  {(monetisation.entitlements.effectiveRequestFeePaise / 100).toFixed(0)} · Future
                  request fee:{" "}
                  {monetisation.config.clientRequestFeePaise !== null
                    ? `₹${(monetisation.config.clientRequestFeePaise / 100).toFixed(0)}/request`
                    : "Price TBD"}
                </p>
              </div>

              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                    Maker Plan
                  </span>
                  <Badge tone="lime">
                    {monetisation.activeMakerSubscription?.status ?? "ACTIVE"}
                  </Badge>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#171717]">
                  {monetisation.activeMakerSubscription?.plan.name ?? "Maker Free Launch Plan"}
                </p>
                <p className="mt-1 text-xs text-[#57534E]">
                  {monetisation.activeMakerSubscription?.expiresAt
                    ? `Expires ${new Date(monetisation.activeMakerSubscription.expiresAt).toLocaleDateString()}`
                    : "Unlimited free bids during launch · Future weekly pass"}
                </p>
              </div>
            </div>
          )}
        </Card>

        {/* Email Verification */}
        <Card padding="lg">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Mail className="h-4 w-4 text-[#57534E]" />
                <h2 className="text-lg font-semibold text-[#171717]">Email address</h2>
                {currentAuth.user.emailVerifiedAt ? (
                  <Badge tone="lime">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified
                  </Badge>
                ) : (
                  <Badge tone="butter">
                    <Clock className="h-3 w-3" />
                    Unverified
                  </Badge>
                )}
                {currentAuth.user.googleLinked && <Badge tone="sky">Google linked</Badge>}
              </div>
              <p className="text-sm font-medium text-[#171717]">{currentAuth.user.email}</p>
              <p className="text-xs text-[#78716C]">
                Private to your account — never shown on your public student profile.
              </p>
            </div>

            {!currentAuth.user.emailVerifiedAt && (
              <Button
                variant="lime"
                size="sm"
                loading={resendingEmail}
                onClick={() => void handleResendVerification()}
              >
                Resend verification email
              </Button>
            )}
          </div>
        </Card>

        {/* Campus Membership */}
        <Card padding="lg">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#57534E]" />
                <h2 className="text-lg font-semibold text-[#171717]">Campus membership</h2>
              </div>
              <p className="mt-1 text-sm text-[#57534E]">
                Your campus determines which student marketplace requests you see and post.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setAddCollegeOpen(true)}>
              <PlusCircle className="h-4 w-4" />
              {currentAuth.memberships.length > 0 ? "Change college" : "Select college"}
            </Button>
          </div>

          <div className="mt-5 space-y-3">
            {currentAuth.memberships.length === 0 ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#171717]">No college selected yet</p>
                  <p className="mt-0.5 text-xs text-[#57534E]">
                    Select your campus so you can browse and post requests inside your college.
                  </p>
                </div>
                <Button variant="lime" size="sm" onClick={() => setAddCollegeOpen(true)}>
                  Select college
                </Button>
              </div>
            ) : (
              currentAuth.memberships.map((membership) => (
                <div
                  key={membership.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#171717]">
                        {membership.college.name}
                      </p>
                      {membership.college.shortName && (
                        <Badge tone="neutral">{membership.college.shortName}</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#57534E]">
                      Role: {membership.role === "COLLEGE_ADMIN" ? "College Admin" : "Student"} ·{" "}
                      {membership.source === "EMAIL_DOMAIN"
                        ? "Matched via college email domain"
                        : "Self-selected campus"}
                    </p>
                  </div>

                  <Badge tone="lime">Active</Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Password Change */}
        <Card padding="lg">
          {currentAuth.user.hasPassword === false ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#57534E]" />
                  <h2 className="text-lg font-semibold text-[#171717]">Password</h2>
                </div>
                <p className="mt-1 text-sm text-[#57534E]">
                  Your account currently signs in using Google. You can set a password anytime via
                  password recovery if you also want email/password login.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => router.push("/forgot-password")}>
                Set password
              </Button>
            </div>
          ) : (
            <form onSubmit={(event) => void handleChangePassword(event)} className="space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#57534E]" />
                <h2 className="text-lg font-semibold text-[#171717]">Change password</h2>
              </div>

              {passwordError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
                >
                  {passwordError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="account-current-password" label="Current password">
                  <Input
                    id="account-current-password"
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </FormField>

                <FormField
                  id="account-new-password"
                  label="New password"
                  helperText="At least 8 characters with a letter and a number."
                >
                  <Input
                    id="account-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </FormField>
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" loading={changingPassword}>
                  Update password
                </Button>
              </div>
            </form>
          )}
        </Card>

        {/* Blocked Students */}
        <Card padding="lg">
          <div className="flex items-center gap-2">
            <Ban className="h-4 w-4 text-[#57534E]" />
            <h2 className="text-lg font-semibold text-[#171717]">Blocked Students</h2>
          </div>
          <p className="mt-1 text-xs text-[#78716C]">
            Blocked users cannot start direct chats or submit bids on your assignment requests.
          </p>
          {blockedUsers.length === 0 ? (
            <p className="mt-3 text-sm text-[#57534E]">You have not blocked anyone.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {blockedUsers.map((blk) => {
                const uname = blk.blockedUser.profile?.username;
                return (
                  <div
                    key={blk.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#171717]">
                        {blk.blockedUser.profile?.fullName ?? "CampusOS Student"}
                      </p>
                      <p className="text-xs text-[#78716C]">@{uname ?? "student"}</p>
                    </div>
                    {uname && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleUnblockUser(uname)}
                      >
                        Unblock
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Sessions / Logout all */}
        <Card tone="coral" padding="lg">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#7F1D1D]" />
                <h2 className="text-lg font-semibold text-[#171717]">Active sessions</h2>
              </div>
              <p className="mt-1 text-sm text-[#5B1313]">
                Sign out from all browsers and devices where your CampusOS session is active.
              </p>
            </div>

            <Button variant="danger" onClick={() => setLogoutAllOpen(true)}>
              <LogOut className="h-4 w-4" />
              Log out everywhere
            </Button>
          </div>
        </Card>
      </div>

      <Dialog
        open={addCollegeOpen}
        onClose={() => setAddCollegeOpen(false)}
        title={currentAuth.memberships.length > 0 ? "Change your college" : "Select a college"}
        description="Choose your college campus. Your membership becomes active immediately."
      >
        <div className="space-y-4">
          <CollegeSelector
            selectedCollegeId={pickedCollege?.id ?? ""}
            onSelect={setPickedCollege}
            onClear={() => setPickedCollege(null)}
            label="Available colleges"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddCollegeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="lime"
              disabled={!pickedCollege}
              loading={addingCollege}
              onClick={() => void handleAddCollege()}
            >
              Confirm college
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={logoutAllOpen}
        onClose={() => setLogoutAllOpen(false)}
        title="Log out from all devices?"
        description="All active CampusOS sessions—including this one—will be revoked immediately."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setLogoutAllOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" loading={loggingOutAll} onClick={() => void handleLogoutAll()}>
            Yes, log out everywhere
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
