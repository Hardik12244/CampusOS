"use client";

import { ArrowRight, CheckCircle2, GraduationCap, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CollegeSelector } from "@/components/CollegeSelector";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SparkSticker } from "@/components/ui/Illustrations";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type CollegeSummary,
  type MembershipItem,
} from "@/lib/api";

interface CollegeOnboardingClientProps {
  initialAuth: AuthSessionData;
  nextPath: string | null;
}

export function CollegeOnboardingClient({ initialAuth, nextPath }: CollegeOnboardingClientProps) {
  const router = useRouter();
  const { auth, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const currentAuth = auth ?? initialAuth;
  const [selectedCollege, setSelectedCollege] = useState<CollegeSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleConfirmCollege() {
    if (!selectedCollege) {
      setErrorMsg("Please search and select your college to continue.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);

    try {
      await apiRequest<{ membership: MembershipItem }>("/api/colleges/select", {
        method: "POST",
        body: { collegeId: selectedCollege.id },
      });

      await refreshAuth();

      showToast({
        tone: "success",
        title: `Joined ${selectedCollege.shortName ?? selectedCollege.name}`,
        description: "Your active campus membership is ready.",
      });

      router.push(nextPath ?? "/");
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg("Could not save your college selection right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-3 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1 text-xs font-medium text-[#57534E]">
            <SparkSticker className="h-4 w-4" />
            <span>One last step</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#171717] sm:text-4xl">
            Select your college
          </h1>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#57534E]">
            Signed in as{" "}
            <span className="font-semibold text-[#171717]">{currentAuth.user.email}</span>. Choose
            your campus to start using CampusOS immediately.
          </p>
        </div>

        <Card tone="lavender" padding="md">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#171717]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#171717]">Instant campus access</p>
              <p className="text-xs leading-relaxed text-[#44403C]">
                Your account email is confirmed. Selecting your college establishes a self-declared
                active student membership so you can browse and post in your campus community right
                away. You can change your college anytime in Account Settings.
              </p>
            </div>
          </div>
        </Card>

        <Card padding="lg">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#57534E]" />
                <h2 className="text-lg font-semibold text-[#171717]">Find your campus</h2>
              </div>
              <Badge tone="lime">
                <CheckCircle2 className="h-3 w-3" />
                Email confirmed
              </Badge>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
              >
                {errorMsg}
              </div>
            )}

            <CollegeSelector
              selectedCollegeId={selectedCollege?.id ?? ""}
              onSelect={setSelectedCollege}
              onClear={() => setSelectedCollege(null)}
            />

            <div className="pt-1">
              <Button
                type="button"
                variant="lime"
                size="lg"
                loading={submitting}
                disabled={!selectedCollege}
                onClick={() => void handleConfirmCollege()}
                className="w-full"
              >
                Confirm college &amp; continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
