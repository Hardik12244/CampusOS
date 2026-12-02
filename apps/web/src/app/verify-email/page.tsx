"use client";

import { ArrowRight, CheckCircle2, Mail, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CelebrationSticker, EnvelopeSticker } from "@/components/ui/Illustrations";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest, type EmailDeliveryInfo } from "@/lib/api";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const { auth, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const token = searchParams.get("token");
  const providerParam = searchParams.get("provider");

  const [verifying, setVerifying] = useState(Boolean(token));
  const [verifiedResult, setVerifiedResult] = useState<{
    emailVerifiedAt: string;
    collegeVerified: boolean;
  } | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;
    async function runVerification() {
      try {
        const result = await apiRequest<{
          message: string;
          emailVerifiedAt: string;
          collegeVerified: boolean;
        }>("/api/auth/verify-email", {
          method: "POST",
          body: { token },
        });
        if (active) {
          setVerifyError(null);
          setVerifiedResult({
            emailVerifiedAt: result.emailVerifiedAt,
            collegeVerified: result.collegeVerified,
          });
          await refreshAuth();
        }
      } catch (error) {
        if (active) {
          setVerifyError(
            error instanceof ApiClientError
              ? error.message
              : "Verification failed. The link may be expired or already used.",
          );
        }
      } finally {
        if (active) {
          setVerifying(false);
        }
      }
    }

    void runVerification();
    return () => {
      active = false;
    };
  }, [token, refreshAuth]);

  async function handleResend() {
    setResending(true);
    try {
      const data = await apiRequest<{ message: string; emailDelivery: EmailDeliveryInfo }>(
        "/api/auth/resend-verification",
        { method: "POST" },
      );
      showToast({
        tone: data.emailDelivery.delivered ? "success" : "info",
        title: data.emailDelivery.delivered
          ? "Verification email sent"
          : "Development verification link generated",
        description: data.emailDelivery.delivered
          ? "Check your inbox and spam folder."
          : "No external email provider is configured yet; inspect the API console log for the link.",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not resend email",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setResending(false);
    }
  }

  const isAlreadyVerified = Boolean(auth?.user.emailVerifiedAt) || Boolean(verifiedResult);
  const primaryMembership = auth?.memberships[0];

  return (
    <div className="bg-subtle-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-lg">
        <Card padding="lg" className="text-center">
          {verifying ? (
            <div className="py-8">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#E9DFFF]">
                <RefreshCw className="h-7 w-7 animate-spin text-[#171717]" />
              </div>
              <h1 className="mt-5 text-2xl font-semibold text-[#171717]">
                Verifying your email...
              </h1>
              <p className="mt-2 text-sm text-[#57534E]">
                Confirming your verification token securely.
              </p>
            </div>
          ) : verifiedResult || (isAlreadyVerified && !verifyError) ? (
            <div className="space-y-5">
              <div className="flex justify-center">
                <CelebrationSticker className="h-20 w-20" />
              </div>
              <div>
                <Badge tone="lime">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Email Verified
                </Badge>
                <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#171717]">
                  Your email is confirmed
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                  Your CampusOS account email is verified.
                  {verifiedResult?.collegeVerified ||
                  primaryMembership?.verificationStatus === "VERIFIED"
                    ? " Your college membership is also verified!"
                    : " Your college membership remains pending until your college domain is configured or campus verification is completed."}
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  href="/onboarding"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#C8F36A] border border-[#b4df56] px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#B9E855]"
                >
                  Continue to onboarding
                  <ArrowRight className="h-4 w-4" />
                </Link>
                {auth?.profile?.username && (
                  <Link
                    href={`/profile/${auth.profile.username}`}
                    className="inline-flex h-11 items-center rounded-full border border-[#E7E5E0] bg-white px-5 text-sm font-medium text-[#171717] hover:bg-[#F4F3EF]"
                  >
                    View profile
                  </Link>
                )}
              </div>
            </div>
          ) : verifyError ? (
            <div className="space-y-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FFE7E7] border border-[#FDC7C7]">
                <ShieldAlert className="h-7 w-7 text-[#991B1B]" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-[#171717]">Verification link issue</h1>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">{verifyError}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                {auth && !auth.user.emailVerifiedAt ? (
                  <Button variant="lime" loading={resending} onClick={() => void handleResend()}>
                    Send a new link
                  </Button>
                ) : (
                  <Link
                    href="/login"
                    className="inline-flex h-11 items-center rounded-full bg-[#171717] px-6 text-sm font-medium text-white hover:bg-[#2a2a2a]"
                  >
                    Log in to request a new link
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex justify-center">
                <EnvelopeSticker className="h-20 w-20" />
              </div>
              <div>
                <Badge tone="lavender">
                  <Mail className="h-3.5 w-3.5" />
                  Verify Email
                </Badge>
                <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#171717]">
                  Check your inbox
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                  {auth?.user.email ? (
                    <>
                      We generated a verification link for{" "}
                      <span className="font-semibold text-[#171717]">{auth.user.email}</span>. Open
                      the link to confirm your email address.
                    </>
                  ) : (
                    "Open the verification link sent to your email address to confirm your account."
                  )}
                </p>
              </div>

              {providerParam === "development" && (
                <div className="rounded-2xl border border-[#F0DC7B] bg-[#FFF6CA] p-3.5 text-left text-xs leading-relaxed text-[#5C4800]">
                  <strong>Development Email Mode:</strong> No external email provider (such as
                  Resend) is configured yet. Check your API server terminal output for the
                  verification URL.
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-1">
                {auth && !auth.user.emailVerifiedAt && (
                  <Button
                    variant="secondary"
                    loading={resending}
                    onClick={() => void handleResend()}
                  >
                    Resend verification link
                  </Button>
                )}
                {auth && (
                  <Link
                    href="/onboarding"
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[#171717] px-6 text-sm font-medium text-white hover:bg-[#2a2a2a]"
                  >
                    Continue onboarding meanwhile
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="flex-1 bg-[#FAFAF8]" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
