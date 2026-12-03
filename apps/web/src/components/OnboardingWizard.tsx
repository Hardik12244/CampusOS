"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  GraduationCap,
  Sparkles,
  User,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { AvatarUploader } from "@/components/AvatarUploader";
import { CollegeSelector } from "@/components/CollegeSelector";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { CelebrationSticker, SparkSticker } from "@/components/ui/Illustrations";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { TagPicker } from "@/components/ui/TagPicker";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type CollegeSummary,
  type MembershipItem,
  type UserProfile,
} from "@/lib/api";
import {
  GRADUATION_YEARS,
  SUGGESTED_BRANCHES,
  SUGGESTED_COURSES,
  SUGGESTED_INTERESTS,
  SUGGESTED_SKILLS,
} from "@/lib/constants";

const STEPS = [
  { number: 1, label: "Basics" },
  { number: 2, label: "College" },
  { number: 3, label: "Interests" },
  { number: 4, label: "Profile" },
  { number: 5, label: "Done" },
] as const;

interface OnboardingDraft {
  step: number;
  fullName: string;
  username: string;
  selectedCollegeId: string;
  course: string;
  branch: string;
  graduationYear: string;
  interests: string[];
  skills: string[];
  bio: string;
}

export function OnboardingWizard({ initialAuth }: { initialAuth: AuthSessionData }) {
  const { auth, setAuth, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const activeAuth = auth ?? initialAuth;
  const draftKey = `campusos_onboarding_draft_${activeAuth.user.id}`;

  const [step, setStep] = useState<number>(activeAuth.profile?.profileCompletedAt ? 5 : 1);
  const [fullName, setFullName] = useState(activeAuth.profile?.fullName ?? "");
  const [username, setUsername] = useState(activeAuth.profile?.username ?? "");
  const [selectedCollegeId, setSelectedCollegeId] = useState(
    activeAuth.memberships[0]?.collegeId ?? "",
  );
  const [course, setCourse] = useState(activeAuth.profile?.course ?? "");
  const [branch, setBranch] = useState(activeAuth.profile?.branch ?? "");
  const [graduationYear, setGraduationYear] = useState(
    activeAuth.profile?.graduationYear ? String(activeAuth.profile.graduationYear) : "",
  );
  const [interests, setInterests] = useState<string[]>(activeAuth.profile?.interests ?? []);
  const [skills, setSkills] = useState<string[]>(activeAuth.profile?.skills ?? []);
  const [bio, setBio] = useState(activeAuth.profile?.bio ?? "");
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(
    activeAuth.profile?.profileImageUrl ?? null,
  );

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    reason?: string;
  }>({ checking: false, available: null });
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  // Restore draft from sessionStorage asynchronously after mount to avoid hydration mismatch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem(draftKey);
        if (!saved) return;
        const parsed = JSON.parse(saved) as Partial<OnboardingDraft>;
        if (parsed.step && parsed.step >= 1 && parsed.step <= 5) setStep(parsed.step);
        if (typeof parsed.fullName === "string" && parsed.fullName) setFullName(parsed.fullName);
        if (typeof parsed.username === "string" && parsed.username) setUsername(parsed.username);
        if (typeof parsed.selectedCollegeId === "string" && parsed.selectedCollegeId) {
          setSelectedCollegeId(parsed.selectedCollegeId);
        }
        if (typeof parsed.course === "string") setCourse(parsed.course);
        if (typeof parsed.branch === "string") setBranch(parsed.branch);
        if (typeof parsed.graduationYear === "string") setGraduationYear(parsed.graduationYear);
        if (Array.isArray(parsed.interests)) setInterests(parsed.interests);
        if (Array.isArray(parsed.skills)) setSkills(parsed.skills);
        if (typeof parsed.bio === "string") setBio(parsed.bio);
      } catch {
        // Ignore malformed draft
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey]);

  useEffect(() => {
    const draft: OnboardingDraft = {
      step,
      fullName,
      username,
      selectedCollegeId,
      course,
      branch,
      graduationYear,
      interests,
      skills,
      bio,
    };
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftKey,
    step,
    fullName,
    username,
    selectedCollegeId,
    course,
    branch,
    graduationYear,
    interests,
    skills,
    bio,
  ]);

  useEffect(() => {
    const candidate = username.trim().toLowerCase();
    if (!candidate || candidate.length < 3) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setUsernameStatus({ checking: true, available: null });
      try {
        const res = await apiRequest<{ available: boolean; reason?: string }>(
          `/api/profiles/check-username/${encodeURIComponent(candidate)}`,
        );
        if (active) {
          setUsernameStatus({ checking: false, available: res.available, reason: res.reason });
        }
      } catch {
        if (active) {
          setUsernameStatus({ checking: false, available: null });
        }
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username]);

  function handleCollegePick(college: CollegeSummary) {
    setSelectedCollegeId(college.id);
  }

  async function saveProfileStep(payload: Record<string, unknown>, nextStep: number) {
    setStepError(null);
    setSaving(true);
    try {
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me", {
        method: "PATCH",
        body: payload,
      });

      setAuth({
        ...activeAuth,
        profile: data.profile,
      });
      setUsername(data.profile.username);
      setStep(nextStep);

      if (nextStep === 5) {
        try {
          window.sessionStorage.removeItem(draftKey);
        } catch {
          // Ignore
        }
        await refreshAuth();
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        setStepError(error.details?.[0]?.message ?? error.message);
      } else {
        setStepError("Could not save your progress. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleStep1Next() {
    if (fullName.trim().length < 2) {
      setStepError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (username.trim().length < 3) {
      setStepError("Please choose a username (at least 3 characters).");
      return;
    }
    await saveProfileStep(
      {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
      },
      2,
    );
  }

  async function handleStep2Next() {
    setStepError(null);
    setSaving(true);
    try {
      if (
        selectedCollegeId &&
        !activeAuth.memberships.some((m) => m.collegeId === selectedCollegeId)
      ) {
        await apiRequest<{ membership: MembershipItem }>("/api/colleges/select", {
          method: "POST",
          body: { collegeId: selectedCollegeId },
        });
      }

      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me", {
        method: "PATCH",
        body: {
          course: course.trim() || null,
          branch: branch.trim() || null,
          graduationYear: graduationYear ? Number(graduationYear) : null,
        },
      });

      await refreshAuth();
      setAuth({
        ...activeAuth,
        profile: data.profile,
      });
      setStep(3);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setStepError(error.details?.[0]?.message ?? error.message);
      } else {
        setStepError("Could not save academic details.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleStep3Next() {
    await saveProfileStep({ interests, skills }, 4);
  }

  async function handleStep4Finish() {
    await saveProfileStep(
      {
        bio: bio.trim() || null,
        completeOnboarding: true,
      },
      5,
    );
    showToast({
      tone: "success",
      title: "Onboarding complete!",
      description: "Your CampusOS student profile is ready.",
    });
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge tone="lime">
              <Sparkles className="h-3.5 w-3.5" />
              Student Onboarding
            </Badge>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-[#171717]">
              Set up your CampusOS identity
            </h1>
          </div>
          <Link
            href="/"
            className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
          >
            Finish later
          </Link>
        </div>

        {/* Progress indicator */}
        <nav
          aria-label="Onboarding steps"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-3"
        >
          <ol className="grid grid-cols-5 gap-2">
            {STEPS.map((item) => {
              const completed = step > item.number || (step === 5 && item.number === 5);
              const current = step === item.number;
              return (
                <li key={item.number} className="flex flex-col items-center gap-1.5 text-center">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                      current
                        ? "border-[#171717] bg-[#C8F36A] text-[#171717]"
                        : completed
                          ? "border-[#171717] bg-[#171717] text-white"
                          : "border-[#E7E5E0] bg-[#FAFAF8] text-[#78716C]"
                    }`}
                  >
                    {completed && !current ? <Check className="h-3.5 w-3.5" /> : item.number}
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      current ? "text-[#171717]" : "text-[#78716C]"
                    }`}
                  >
                    {item.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>

        <Card padding="lg">
          {stepError && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
            >
              {stepError}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-[#171717]">Step 1 · Basic info</h2>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Choose how classmates find and recognize you on campus.
                  </p>
                </div>
                <div className="hidden rounded-2xl bg-[#FFF0A8] p-2.5 sm:block">
                  <User className="h-5 w-5 text-[#171717]" />
                </div>
              </div>

              <FormField id="onboard-fullname" label="Full name">
                <Input
                  id="onboard-fullname"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Aarav Sharma"
                  maxLength={80}
                />
              </FormField>

              <FormField
                id="onboard-username"
                label="Username"
                helperText="Lowercase letters, numbers, underscores, and hyphens (3–30 chars)."
              >
                <Input
                  id="onboard-username"
                  value={username}
                  onChange={(event) => {
                    const next = event.target.value.toLowerCase();
                    setUsername(next);
                    if (next.trim().length < 3) {
                      setUsernameStatus({ checking: false, available: null });
                    }
                  }}
                  placeholder="aarav_sharma"
                  maxLength={30}
                />
              </FormField>

              {usernameStatus.checking ? (
                <p className="text-xs text-[#78716C]">Checking username availability...</p>
              ) : usernameStatus.available === true ? (
                <p className="text-xs font-medium text-[#2F5200]">@{username} is available</p>
              ) : usernameStatus.available === false ? (
                <p className="text-xs font-medium text-[#B91C1C]">
                  {usernameStatus.reason ?? `@${username} is already taken`}
                </p>
              ) : null}

              <div className="flex justify-end pt-2">
                <Button variant="lime" loading={saving} onClick={() => void handleStep1Next()}>
                  Save & continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-[#171717]">
                    Step 2 · College & academics
                  </h2>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Confirm your campus and add your course, branch, and batch year.
                  </p>
                </div>
                <div className="hidden rounded-2xl bg-[#DCEEFF] p-2.5 sm:block">
                  <GraduationCap className="h-5 w-5 text-[#171717]" />
                </div>
              </div>

              <CollegeSelector
                selectedCollegeId={selectedCollegeId}
                onSelect={handleCollegePick}
                onClear={() => setSelectedCollegeId("")}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="onboard-course" label="Course" optional>
                  <Input
                    id="onboard-course"
                    list="campusos-courses"
                    value={course}
                    onChange={(event) => setCourse(event.target.value)}
                    placeholder="e.g. B.Tech"
                    maxLength={80}
                  />
                  <datalist id="campusos-courses">
                    {SUGGESTED_COURSES.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </FormField>

                <FormField id="onboard-grad-year" label="Graduation year" optional>
                  <Select
                    id="onboard-grad-year"
                    value={graduationYear}
                    onChange={(event) => setGraduationYear(event.target.value)}
                  >
                    <option value="">Select year</option>
                    {GRADUATION_YEARS.map((year) => (
                      <option key={year} value={String(year)}>
                        Class of {year}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <FormField id="onboard-branch" label="Branch / Major" optional>
                <Input
                  id="onboard-branch"
                  list="campusos-branches"
                  value={branch}
                  onChange={(event) => setBranch(event.target.value)}
                  placeholder="e.g. Computer Science & Engineering"
                  maxLength={80}
                />
                <datalist id="campusos-branches">
                  {SUGGESTED_BRANCHES.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </FormField>

              <div className="flex items-center justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="lime" loading={saving} onClick={() => void handleStep2Next()}>
                  Save & continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-[#171717]">
                  Step 3 · Interests & skills
                </h2>
                <p className="mt-1 text-sm text-[#57534E]">
                  Pick topics you care about and skills you bring to campus projects.
                </p>
              </div>

              <TagPicker
                label="Interests"
                helperText="Societies, events, hobbies, or topics you want to explore."
                suggestions={SUGGESTED_INTERESTS}
                selected={interests}
                onChange={setInterests}
                chipTone="lavender"
                placeholder="Add another interest..."
              />

              <TagPicker
                label="Skills"
                helperText="Technical, creative, or leadership skills."
                suggestions={SUGGESTED_SKILLS}
                selected={skills}
                onChange={setSkills}
                chipTone="lime"
                placeholder="Add another skill..."
              />

              <div className="flex items-center justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="lime" loading={saving} onClick={() => void handleStep3Next()}>
                  Save & continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-[#171717]">Step 4 · Photo & short bio</h2>
                <p className="mt-1 text-sm text-[#57534E]">
                  Put a face to your profile and introduce yourself in a couple of lines.
                </p>
              </div>

              <AvatarUploader
                fullName={fullName || activeAuth.profile?.fullName || "Student"}
                imageUrl={profileImageUrl}
                onProfileUpdated={(updatedProfile) => {
                  setProfileImageUrl(updatedProfile.profileImageUrl);
                  setAuth({
                    ...activeAuth,
                    profile: updatedProfile,
                  });
                }}
              />

              <FormField
                id="onboard-bio"
                label="Bio"
                optional
                helperText={`${bio.length}/500 characters`}
              >
                <Textarea
                  id="onboard-bio"
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  placeholder="Tell your campus what you are building, learning, or excited about..."
                  maxLength={500}
                />
              </FormField>

              <div className="flex items-center justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="lime" loading={saving} onClick={() => void handleStep4Finish()}>
                  Complete profile
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-6 py-4 text-center">
              <div className="flex justify-center">
                <CelebrationSticker className="h-24 w-24" />
              </div>

              <div>
                <Badge tone="lime">
                  <SparkSticker className="h-3.5 w-3.5" />
                  Profile Ready
                </Badge>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717]">
                  You&apos;re all set, {fullName || activeAuth.profile?.fullName}!
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#57534E]">
                  Your CampusOS student profile is live at{" "}
                  <span className="font-semibold text-[#171717]">
                    /profile/{username || activeAuth.profile?.username}
                  </span>
                  . You can update your details anytime from settings.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  href={`/profile/${username || activeAuth.profile?.username}`}
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[#171717] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#2a2a2a]"
                >
                  View my profile
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-12 items-center rounded-full border border-[#E7E5E0] bg-white px-6 text-sm font-medium text-[#171717] hover:bg-[#F4F3EF]"
                >
                  Go to CampusOS home
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
