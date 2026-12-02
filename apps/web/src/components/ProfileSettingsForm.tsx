"use client";

import { ExternalLink, Save } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { AvatarUploader } from "@/components/AvatarUploader";
import { SettingsTabs } from "@/components/SettingsTabs";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { TagPicker } from "@/components/ui/TagPicker";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest, type AuthSessionData, type UserProfile } from "@/lib/api";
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
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
