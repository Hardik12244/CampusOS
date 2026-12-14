"use client";

import { ExternalLink, QrCode, Save, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { AvatarUploader } from "@/components/AvatarUploader";
import { SettingsTabs } from "@/components/SettingsTabs";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { TagPicker } from "@/components/ui/TagPicker";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type UpiVisibility,
  type UserProfile,
} from "@/lib/api";
import {
  GRADUATION_YEARS,
  SUGGESTED_BRANCHES,
  SUGGESTED_COURSES,
  SUGGESTED_INTERESTS,
  SUGGESTED_SKILLS,
} from "@/lib/constants";

export function ProfileSettingsForm({ initialAuth }: { initialAuth: AuthSessionData }) {
  const { auth, setAuth } = useAuth();
  const { showToast } = useToast();

  const currentAuth = auth ?? initialAuth;
  const initialProfile = currentAuth.profile;

  const [fullName, setFullName] = useState(initialProfile?.fullName ?? "");
  const [username, setUsername] = useState(initialProfile?.username ?? "");
  const [bio, setBio] = useState(initialProfile?.bio ?? "");
  const [course, setCourse] = useState(initialProfile?.course ?? "");
  const [branch, setBranch] = useState(initialProfile?.branch ?? "");
  const [graduationYear, setGraduationYear] = useState(
    initialProfile?.graduationYear ? String(initialProfile.graduationYear) : "",
  );
  const [skills, setSkills] = useState<string[]>(initialProfile?.skills ?? []);
  const [interests, setInterests] = useState<string[]>(initialProfile?.interests ?? []);
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(
    initialProfile?.profileImageUrl ?? null,
  );
  const [upiId, setUpiId] = useState(initialProfile?.upiId ?? "");
  const [upiVisibility, setUpiVisibility] = useState<UpiVisibility>(
    initialProfile?.upiVisibility ?? "JOB_PARTICIPANTS_ONLY",
  );
  const [upiQrUrl, setUpiQrUrl] = useState<string | null>(initialProfile?.upiQrUrl ?? null);
  const [uploadingQr, setUploadingQr] = useState(false);
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleQrUpload(file: File | undefined) {
    if (!file) return;
    setUploadingQr(true);
    try {
      const formData = new FormData();
      formData.append("upiQr", file);
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me/upi-qr", {
        method: "POST",
        formData,
      });
      setUpiQrUrl(data.profile.upiQrUrl ?? null);
      setAuth({ ...currentAuth, profile: data.profile });
      showToast({
        tone: "success",
        title: "UPI QR uploaded",
        description: "Clients can scan this during direct handover if visible.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not upload UPI QR",
        description:
          error instanceof ApiClientError ? error.message : "Upload a PNG, JPEG, or WebP.",
      });
    } finally {
      setUploadingQr(false);
    }
  }

  async function handleQrRemove() {
    setUploadingQr(true);
    try {
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me/upi-qr", {
        method: "DELETE",
      });
      setUpiQrUrl(null);
      setAuth({ ...currentAuth, profile: data.profile });
      showToast({ tone: "info", title: "UPI QR removed" });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not remove UPI QR",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setUploadingQr(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSaving(true);

    try {
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me", {
        method: "PATCH",
        body: {
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          bio: bio.trim() || null,
          course: course.trim() || null,
          branch: branch.trim() || null,
          graduationYear: graduationYear ? Number(graduationYear) : null,
          skills,
          interests,
          upiId: upiId.trim() || null,
          upiVisibility,
        },
      });

      setAuth({
        ...currentAuth,
        profile: data.profile,
      });
      setUsername(data.profile.username);

      showToast({
        tone: "success",
        title: "Profile saved",
        description: "Your public student profile has been updated.",
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMsg(error.details?.[0]?.message ?? error.message);
      } else {
        setErrorMsg("Unable to save your profile right now.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#171717]">Settings</h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Manage how your student identity appears across CampusOS.
            </p>
          </div>
          <Link
            href={`/profile/${username || initialProfile?.username}`}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
          >
            View public profile
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        <SettingsTabs />

        <Card padding="lg">
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
              >
                {errorMsg}
              </div>
            )}

            <AvatarUploader
              fullName={fullName || "Student"}
              imageUrl={profileImageUrl}
              onProfileUpdated={(updatedProfile) => {
                setProfileImageUrl(updatedProfile.profileImageUrl);
                setAuth({
                  ...currentAuth,
                  profile: updatedProfile,
                });
              }}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="settings-fullname" label="Full name">
                <Input
                  id="settings-fullname"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  minLength={2}
                  maxLength={80}
                />
              </FormField>

              <FormField
                id="settings-username"
                label="Username"
                helperText="Used in your profile URL (/profile/username)."
              >
                <Input
                  id="settings-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase())}
                  required
                  minLength={3}
                  maxLength={30}
                />
              </FormField>
            </div>

            <FormField
              id="settings-bio"
              label="Bio"
              optional
              helperText={`${bio.length}/500 characters`}
            >
              <Textarea
                id="settings-bio"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                placeholder="Share what you study, build, or look forward to on campus..."
                maxLength={500}
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField id="settings-course" label="Course" optional>
                <Input
                  id="settings-course"
                  list="settings-courses-list"
                  value={course}
                  onChange={(event) => setCourse(event.target.value)}
                  placeholder="B.Tech"
                  maxLength={80}
                />
                <datalist id="settings-courses-list">
                  {SUGGESTED_COURSES.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </FormField>

              <FormField id="settings-branch" label="Branch" optional>
                <Input
                  id="settings-branch"
                  list="settings-branches-list"
                  value={branch}
                  onChange={(event) => setBranch(event.target.value)}
                  placeholder="Computer Science"
                  maxLength={80}
                />
                <datalist id="settings-branches-list">
                  {SUGGESTED_BRANCHES.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </FormField>

              <FormField id="settings-grad-year" label="Graduation year" optional>
                <Select
                  id="settings-grad-year"
                  value={graduationYear}
                  onChange={(event) => setGraduationYear(event.target.value)}
                >
                  <option value="">Select year</option>
                  {GRADUATION_YEARS.map((year) => (
                    <option key={year} value={String(year)}>
                      {year}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <TagPicker
              label="Skills"
              suggestions={SUGGESTED_SKILLS}
              selected={skills}
              onChange={setSkills}
              chipTone="lime"
              placeholder="Add custom skill..."
            />

            <TagPicker
              label="Interests"
              suggestions={SUGGESTED_INTERESTS}
              selected={interests}
              onChange={setInterests}
              chipTone="lavender"
              placeholder="Add custom interest..."
            />

            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#171717]" />
                  <h3 className="text-sm font-semibold text-[#171717]">
                    Direct UPI details (optional, for physical handover)
                  </h3>
                </div>
                <p className="mt-1 text-xs text-[#57534E]">
                  No bank account numbers or PAN details are required or stored. Share an optional
                  UPI ID or QR image for direct client-to-maker payments during campus handover.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="profile-upi-id"
                  label="UPI ID (VPA)"
                  helperText="Example: yourname@okicici"
                >
                  <Input
                    id="profile-upi-id"
                    value={upiId}
                    onChange={(event) => setUpiId(event.target.value)}
                    placeholder="student@okaxis"
                  />
                </FormField>

                <FormField
                  id="profile-upi-visibility"
                  label="UPI visibility"
                  helperText="Control who sees your UPI ID / QR."
                >
                  <Select
                    id="profile-upi-visibility"
                    value={upiVisibility}
                    onChange={(event) => setUpiVisibility(event.target.value as UpiVisibility)}
                  >
                    <option value="JOB_PARTICIPANTS_ONLY">Active job participants only</option>
                    <option value="PUBLIC">Visible on public profile</option>
                  </Select>
                </FormField>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {upiQrUrl ? (
                  <img
                    src={upiQrUrl}
                    alt="Maker UPI QR code"
                    className="h-24 w-24 rounded-xl border border-[#E7E5E0] bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-[#D6D3CD] bg-white text-[11px] text-[#78716C]">
                    No QR image
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={qrInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleQrUpload(e.target.files?.[0])}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={uploadingQr}
                    onClick={() => qrInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {upiQrUrl ? "Replace UPI QR" : "Upload UPI QR"}
                  </Button>
                  {upiQrUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={uploadingQr}
                      onClick={() => void handleQrRemove()}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#F4F3EF] pt-4">
              <Button type="submit" variant="lime" size="lg" loading={saving}>
                <Save className="h-4 w-4" />
                Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
