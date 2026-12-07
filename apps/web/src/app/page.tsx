import {
  ArrowRight,
  CheckCircle2,
  MailCheck,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CampusCardSticker, EnvelopeSticker, SparkSticker } from "@/components/ui/Illustrations";
import { getServerAuth } from "@/lib/server-auth";

export default async function HomePage() {
  const auth = await getServerAuth();
  const primaryMembership = auth?.memberships[0];
  const needsEmailVerification = Boolean(auth && !auth.user.emailVerifiedAt);

  return (
    <div className="bg-subtle-grid flex-1">
      <section className="mx-auto max-w-5xl px-6 pt-12 pb-16 sm:pt-20 sm:pb-24">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#44403C] shadow-2xs">
            <SparkSticker className="h-4 w-4" />
            <span>College-exclusive student platform</span>
          </div>

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-[#171717] sm:text-6xl sm:leading-[1.06]">
            One platform. Everything happening inside your college.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#57534E] sm:text-lg">
            Create your verified student identity, connect with your campus, showcase your skills
            and interests, and get ready for everything coming to CampusOS.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {!auth ? (
              <>
                <Link
                  href="/signup"
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] border border-[#b4df56] shadow-xs transition-all hover:bg-[#B9E855]"
                >
                  Create student account
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-6 text-sm font-medium text-[#171717] shadow-2xs transition-colors hover:bg-[#F4F3EF]"
                >
                  Log in
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/assignments"
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[#C8F36A] px-6 text-sm font-semibold text-[#171717] border border-[#b4df56] shadow-xs transition-all hover:bg-[#B9E855]"
                >
                  Assignment Marketplace
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/my-jobs"
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[#171717] px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#2a2a2a]"
                >
                  My Jobs
                </Link>
                <Link
                  href={`/profile/${auth.profile?.username}`}
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-6 text-sm font-medium text-[#171717] shadow-2xs transition-colors hover:bg-[#F4F3EF]"
                >
                  Open my profile
                </Link>
                <Link
                  href="/settings/account"
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-6 text-sm font-medium text-[#171717] shadow-2xs transition-colors hover:bg-[#F4F3EF]"
                >
                  Account settings
                </Link>
              </>
            )}
          </div>
        </div>

        {auth && (
          <Card className="mx-auto mt-10 max-w-3xl" padding="md">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={auth.profile?.fullName ?? "Student"}
                  imageUrl={auth.profile?.profileImageUrl}
                  size="lg"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-[#171717]">
                      Welcome back, {auth.profile?.fullName}
                    </h2>
                    {primaryMembership ? (
                      <Badge tone="lime">
                        {primaryMembership.college.shortName ?? primaryMembership.college.name} ·
                        Active
                      </Badge>
                    ) : (
                      <Badge tone="butter">Select your college</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[#57534E]">
                    @{auth.profile?.username} ·{" "}
                    {needsEmailVerification ? "Email verification pending" : "Email verified"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {!primaryMembership && (
                  <Link
                    href="/onboarding"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#b4df56] bg-[#C8F36A] px-3.5 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#B9E855]"
                  >
                    Select your college
                  </Link>
                )}
                {needsEmailVerification && (
                  <Link
                    href="/verify-email"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FFF0A8] px-3.5 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#fae68b]"
                  >
                    <MailCheck className="h-3.5 w-3.5" />
                    Verify email
                  </Link>
                )}
                <Link
                  href="/settings/profile"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                >
                  Edit profile
                </Link>
              </div>
            </div>
          </Card>
        )}

        <div className="mt-14 grid gap-5 md:grid-cols-12">
          <Card tone="butter" padding="lg" className="md:col-span-5 flex flex-col justify-between">
            <div>
              <Badge tone="neutral">Student Identity</Badge>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-[#171717]">
                Your campus profile, not an ERP form.
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#44403C]">
                Share your course, branch, graduation year, skills, and interests in a clean
                personal profile built for classmates and collaborators.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between rounded-2xl border border-[#171717]/10 bg-white/90 p-3.5">
              <div className="flex items-center gap-2.5">
                <UserCheck className="h-4 w-4 text-[#171717]" />
                <span className="text-xs font-semibold text-[#171717]">
                  Customizable @username & tags
                </span>
              </div>
              <Sparkles className="h-4 w-4 text-[#57534E]" />
            </div>
          </Card>

          <div className="grid gap-5 md:col-span-7">
            <div className="grid gap-5 sm:grid-cols-2">
              <Card tone="lavender" padding="md" className="flex flex-col justify-between">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="neutral">Email</Badge>
                  <EnvelopeSticker className="h-14 w-14" />
                </div>
                <div className="mt-4">
                  <h3 className="text-lg font-semibold text-[#171717]">Verified accounts</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#44403C]">
                    Argon2id passwords, HttpOnly sessions, and 6-digit OTP verification & password
                    reset protection.
                  </p>
                </div>
              </Card>

              <Card tone="sky" padding="md" className="flex flex-col justify-between">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="neutral">Campus</Badge>
                  <CampusCardSticker className="h-14 w-14" />
                </div>
                <div className="mt-4">
                  <h3 className="text-lg font-semibold text-[#171717]">Campus marketplace</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#44403C]">
                    Browse assignment requests, share reference notes, and collaborate inside your
                    college.
                  </p>
                </div>
              </Card>
            </div>

            <Card tone="lime" padding="md">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#171717]" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#2F5200]">
                      Ready for CampusOS Modules
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-[#171717]">
                    Foundational roles, private account isolation, and assignment marketplace access
                    are live for CampusOS.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] shadow-2xs">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#2F5200]" />
                  Phase 2 Active
                </div>
              </div>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
