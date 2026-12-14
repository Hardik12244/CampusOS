import {
  Building2,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Pencil,
  QrCode,
  ShieldCheck,
  Star,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MessageStudentButton } from "@/components/profile/MessageStudentButton";
import { ProfileSafetyActions } from "@/components/profile/ProfileSafetyActions";
import { ReportMembershipButton } from "@/components/profile/ReportMembershipButton";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SparkSticker } from "@/components/ui/Illustrations";
import { getServerAuth, getServerPublicProfile } from "@/lib/server-auth";

interface PublicProfilePageProps {
  params: Promise<{ username: string }>;
}

const CHIP_ACCENTS = ["lime", "lavender", "sky", "butter"] as const;

export default async function PublicProfilePage({ params }: PublicProfilePageProps) {
  const { username } = await params;
  const [auth, profileResult] = await Promise.all([
    getServerAuth(),
    getServerPublicProfile(username),
  ]);

  if (!auth || profileResult.unauthorized) {
    redirect(`/login?next=${encodeURIComponent(`/profile/${username}`)}`);
  }

  const { profile } = profileResult;
  if (!profile) {
    notFound();
  }

  const isOwnProfile = auth.profile?.username === profile.username;
  const primaryCollege = profile.colleges[0];

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Identity Hero Card */}
        <Card padding="none" className="overflow-hidden">
          <div className="h-28 bg-gradient-to-r from-[#ECFAD0] via-[#E9DFFF] to-[#DCEEFF] border-b border-[#E7E5E0]" />

          <div className="px-6 pb-8 sm:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                <div className="rounded-full bg-white p-1.5 shadow-sm w-fit">
                  <Avatar name={profile.fullName} imageUrl={profile.profileImageUrl} size="xl" />
                </div>
                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-semibold tracking-tight text-[#171717] sm:text-3xl">
                      {profile.fullName}
                    </h1>
                    {profile.profileCompletedAt && (
                      <Badge tone="lime">
                        <CheckCircle2 className="h-3 w-3" />
                        Profile complete
                      </Badge>
                    )}
                    {profile.ratingSummary.reviewCount > 0 && (
                      <Badge tone="butter">
                        <Star className="h-3 w-3 fill-[#171717]" />
                        {profile.ratingSummary.averageRating?.toFixed(1)} ·{" "}
                        {profile.ratingSummary.reviewCount}{" "}
                        {profile.ratingSummary.reviewCount === 1 ? "review" : "reviews"}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-medium text-[#57534E]">@{profile.username}</p>
                </div>
              </div>

              {isOwnProfile ? (
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/settings/profile"
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit profile
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <MessageStudentButton
                    recipientUserId={profile.userId}
                    recipientName={profile.fullName}
                  />
                  <ProfileSafetyActions
                    targetUserId={profile.userId}
                    targetUsername={profile.username}
                    targetName={profile.fullName}
                    initialBlocked={Boolean(profile.blockStatus?.isBlockedByViewer)}
                  />
                  {primaryCollege && (
                    <ReportMembershipButton
                      reportedUserId={profile.userId}
                      collegeId={primaryCollege.id}
                      collegeName={primaryCollege.name}
                      studentName={profile.fullName}
                    />
                  )}
                </div>
              )}
            </div>

            {profile.bio ? (
              <p className="mt-6 max-w-2xl text-base leading-relaxed text-[#292524]">
                {profile.bio}
              </p>
            ) : isOwnProfile ? (
              <p className="mt-6 text-sm italic text-[#78716C]">
                Add a short bio in your profile settings to introduce yourself to your campus.
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3 border-t border-[#F4F3EF] pt-5">
              {primaryCollege && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-1.5 text-xs font-medium text-[#171717]">
                  <Building2 className="h-3.5 w-3.5 text-[#57534E]" />
                  <span>{primaryCollege.name}</span>
                </div>
              )}

              {(profile.course || profile.branch) && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-1.5 text-xs font-medium text-[#171717]">
                  <GraduationCap className="h-3.5 w-3.5 text-[#57534E]" />
                  <span>{[profile.course, profile.branch].filter(Boolean).join(" · ")}</span>
                </div>
              )}

              {profile.graduationYear && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3.5 py-1.5 text-xs font-medium text-[#171717]">
                  <Calendar className="h-3.5 w-3.5 text-[#57534E]" />
                  <span>Class of {profile.graduationYear}</span>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Accountability & Verified Track Record */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#171717]" />
              <h2 className="text-lg font-semibold text-[#171717]">Verified Track Record</h2>
            </div>
            <span className="text-xs text-[#78716C]">
              Based on confirmed completions &amp; verified admin records only
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="text-xs font-medium text-[#57534E]">Completed Jobs</p>
              <p className="mt-1 text-2xl font-semibold text-[#171717]">
                {profile.trustStats?.completedJobsCount ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="text-xs font-medium text-[#57534E]">Cancellations</p>
              <p className="mt-1 text-2xl font-semibold text-[#171717]">
                {profile.trustStats?.cancelledJobsCount ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4">
              <p className="text-xs font-medium text-[#57534E]">Verified No-Shows</p>
              <p className="mt-1 text-2xl font-semibold text-[#171717]">
                {profile.trustStats?.noShowCount ?? 0}
              </p>
            </div>
          </div>

          {(profile.upiId || profile.upiQrUrl) && (
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E7E5E0] bg-[#ECFAD0]/45 p-4">
              {profile.upiQrUrl && (
                <img
                  src={profile.upiQrUrl}
                  alt={`${profile.fullName} UPI QR`}
                  className="h-20 w-20 rounded-xl border border-[#E7E5E0] bg-white object-contain p-1"
                />
              )}
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2F5200]">
                  <QrCode className="h-3.5 w-3.5" />
                  Direct UPI Details
                </div>
                {profile.upiId && (
                  <p className="mt-1 text-sm font-semibold text-[#171717]">
                    UPI ID: {profile.upiId}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-[#57534E]">
                  Offline UPI/cash transfers are direct between students and cannot be verified by
                  CampusOS.
                </p>
              </div>
            </div>
          )}
        </Card>

        {/* Skills & Interests Bento */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card padding="lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#171717]">Skills</h2>
              <Badge tone="lime">{profile.skills.length}</Badge>
            </div>
            {profile.skills.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {profile.skills.map((skill, index) => (
                  <Badge key={skill} tone={CHIP_ACCENTS[index % CHIP_ACCENTS.length]}>
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState
                  illustration={<SparkSticker className="h-10 w-10" />}
                  title="No skills added yet"
                  description={
                    isOwnProfile
                      ? "Add skills you want classmates to know about."
                      : "This student has not listed skills yet."
                  }
                />
              </div>
            )}
          </Card>

          <Card padding="lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#171717]">Interests</h2>
              <Badge tone="lavender">{profile.interests.length}</Badge>
            </div>
            {profile.interests.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {profile.interests.map((interest, index) => (
                  <Badge key={interest} tone={CHIP_ACCENTS[(index + 1) % CHIP_ACCENTS.length]}>
                    {interest}
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState
                  illustration={<SparkSticker className="h-10 w-10" />}
                  title="No interests added yet"
                  description={
                    isOwnProfile
                      ? "Share campus activities, clubs, or topics you enjoy."
                      : "This student has not listed interests yet."
                  }
                />
              </div>
            )}
          </Card>
        </div>

        {/* Reviews & Ratings Section */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-[#171717]">Reviews & Ratings</h2>
              <p className="mt-0.5 text-xs text-[#57534E]">
                Verified reviews from completed CampusOS assignment jobs.
              </p>
            </div>
            {profile.ratingSummary.reviewCount > 0 ? (
              <Badge tone="butter">
                <Star className="h-3.5 w-3.5 fill-[#171717]" />
                {profile.ratingSummary.averageRating?.toFixed(1)} average ·{" "}
                {profile.ratingSummary.reviewCount}{" "}
                {profile.ratingSummary.reviewCount === 1 ? "review" : "reviews"}
              </Badge>
            ) : (
              <Badge tone="neutral">No reviews yet</Badge>
            )}
          </div>

          {profile.reviews.length > 0 ? (
            <div className="space-y-3">
              {profile.reviews.map((review) => (
                <div
                  key={review.id}
                  className="rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 space-y-2.5"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        name={review.reviewer.fullName}
                        imageUrl={review.reviewer.profileImageUrl}
                        size="sm"
                      />
                      <div>
                        <Link
                          href={`/profile/${review.reviewer.username}`}
                          className="text-sm font-semibold text-[#171717] hover:underline"
                        >
                          {review.reviewer.fullName}
                        </Link>
                        <p className="text-xs text-[#78716C]">
                          For: {review.assignmentTitle} ·{" "}
                          {new Date(review.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-4 w-4 ${
                            idx < review.rating ? "fill-[#171717] text-[#171717]" : "text-[#D6D3CD]"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {review.comment && (
                    <p className="text-sm leading-relaxed text-[#292524]">{review.comment}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              illustration={<SparkSticker className="h-10 w-10" />}
              title="No completed job reviews yet"
              description="Ratings and written feedback appear here after completing an assignment job."
            />
          )}
        </Card>
      </div>
    </div>
  );
}
