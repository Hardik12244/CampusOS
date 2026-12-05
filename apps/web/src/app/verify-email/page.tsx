"use client";

import { ArrowRight, CheckCircle2, Clock, Mail, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { CelebrationSticker, EnvelopeSticker } from "@/components/ui/Illustrations";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest, type EmailDeliveryInfo } from "@/lib/api";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const initialEmail = searchParams.get("email")?.trim() ?? "";
  const providerParam = searchParams.get("provider");

  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [verifiedResult, setVerifiedResult] = useState<{
    emailVerifiedAt: string;
    collegeVerified: boolean;
  } | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedOtp = otp.replace(/\D/g, "").slice(0, 6);

    if (!normalizedEmail) {
      setErrorMsg("Enter the email address you registered with.");
      return;
    }

    if (normalizedOtp.length !== 6) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }

    setVerifying(true);
    try {
      const result = await apiRequest<{
        message: string;
        emailVerifiedAt: string;
        collegeVerified: boolean;
      }>("/api/auth/verify-email", {
        method: "POST",
        body: {
          email: normalizedEmail,
          otp: normalizedOtp,
        },
      });

      setVerifiedResult({
        emailVerifiedAt: result.emailVerifiedAt,
        collegeVerified: result.collegeVerified,
      });

      showToast({
        tone: "success",
        title: "Email verified",
        description: "Your account is active. You can log in to CampusOS now.",
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorCode(error.code ?? null);
        setErrorMsg(error.message);
      } else {
        setErrorMsg("Verification failed. Please check the code and try again.");
      }
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setErrorMsg("Enter your email address before requesting a new OTP code.");
      return;
    }

    setErrorMsg(null);
    setErrorCode(null);
    setResending(true);

    try {
      const data = await apiRequest<{ message: string; emailDelivery: EmailDeliveryInfo }>(
        "/api/auth/resend-verification",
        {
          method: "POST",
          body: { email: normalizedEmail },
        },
      );

      setOtp("");
      setCooldownSeconds(60);

      showToast({
        tone: data.emailDelivery.delivered ? "success" : "info",
        title: data.emailDelivery.delivered ? "New OTP sent" : "Development OTP generated",
        description: data.emailDelivery.delivered
          ? "Check your inbox for your new 6-digit verification code."
          : "Check your CampusOS API server terminal logs for the new 6-digit OTP.",
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorCode(error.code ?? null);
        setErrorMsg(error.message);
        const match = error.message.match(/wait (\d+) seconds/i);
        if (match?.[1]) {
          setCooldownSeconds(Number(match[1]));
        }
      } else {
        setErrorMsg("Could not resend the verification code right now. Please try again.");
      }
    } finally {
      setResending(false);
    }
  }

  const normalizedEmail = email.trim().toLowerCase();
  const loginHref = normalizedEmail
    ? `/login?email=${encodeURIComponent(normalizedEmail)}`
    : "/login";

  return (
    <div className="bg-subtle-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-lg">
        <Card padding="lg">
          {verifiedResult ? (
            <div className="space-y-5 text-center">
              <div className="flex justify-center">
                <CelebrationSticker className="h-20 w-20" />
              </div>
              <div>
                <Badge tone="lime">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Email Verified
                </Badge>
                <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#171717]">
                  Your account is verified
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                  <span className="font-semibold text-[#171717]">{normalizedEmail}</span> is now
                  confirmed. Log in to start browsing and posting in CampusOS.
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  href={loginHref}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#C8F36A] border border-[#b4df56] px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#B9E855]"
                >
                  Log in to CampusOS
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="text-center">
                <div className="flex justify-center">
                  <EnvelopeSticker className="h-16 w-16" />
                </div>
                <div className="mt-3">
                  <Badge tone="lavender">
                    <Mail className="h-3.5 w-3.5" />
                    OTP Verification
                  </Badge>
                </div>
                <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#171717]">
                  Enter your 6-digit code
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                  {initialEmail ? (
                    <>
                      We generated a 6-digit verification code for{" "}
                      <span className="font-semibold text-[#171717]">{initialEmail}</span>. It
                      expires in 10 minutes.
                    </>
                  ) : (
                    "Enter your registered college email and the 6-digit OTP code sent to you."
                  )}
                </p>
              </div>

              {providerParam === "development" && (
                <div className="rounded-2xl border border-[#F0DC7B] bg-[#FFF6CA] p-3.5 text-left text-xs leading-relaxed text-[#5C4800]">
                  <strong>Development Mode:</strong> No external email provider is active locally.
                  Check your CampusOS API server terminal output for the <code>[DEV OTP]</code>{" "}
                  line.
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
                >
                  <p>{errorMsg}</p>
                  {errorCode === "EMAIL_ALREADY_VERIFIED" && (
                    <Link
                      href={loginHref}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#171717] underline underline-offset-4"
                    >
                      Go to login
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              )}

              <form onSubmit={(event) => void handleVerify(event)} className="space-y-4">
                <FormField id="verify-email-address" label="Email address">
                  <Input
                    id="verify-email-address"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@bpitindia.com"
                    autoComplete="email"
                    required
                  />
                </FormField>

                <FormField
                  id="verify-otp-code"
                  label="6-digit OTP code"
                  helperText="Enter numbers only. Up to 5 attempts per code."
                >
                  <Input
                    id="verify-otp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="text-center font-mono text-2xl font-semibold tracking-[0.45em]"
                    required
                  />
                </FormField>

                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  loading={verifying}
                  className="w-full"
                >
                  Verify email
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F4F3EF] pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={resending}
                  disabled={cooldownSeconds > 0}
                  onClick={() => void handleResend()}
                >
                  {cooldownSeconds > 0 ? (
                    <>
                      <Clock className="h-3.5 w-3.5" />
                      Resend in {cooldownSeconds}s
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Resend OTP code
                    </>
                  )}
                </Button>

                <Link
                  href="/signup"
                  className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
                >
                  Use another email
                </Link>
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
