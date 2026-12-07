"use client";

import { ArrowRight, KeyRound, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  GoogleAuthButton,
  OAuthDivider,
  getGoogleOAuthErrorMessage,
} from "@/components/GoogleAuthButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest, type EmailDeliveryInfo } from "@/lib/api";

interface RegisterResponse {
  message: string;
  email: string;
  collegeAssigned: boolean;
  collegeName: string | null;
  emailDelivery: EmailDeliveryInfo;
}

function SignupFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const rawNext = searchParams.get("next");
  const safeNext = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;
  const oauthError = getGoogleOAuthErrorMessage(searchParams.get("oauth_error"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const displayedError = formError ?? oauthError;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (password !== confirmPassword) {
      setFormError("Passwords do not match. Please enter the same password twice.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest<RegisterResponse>("/api/auth/register", {
        method: "POST",
        body: {
          email: normalizedEmail,
          password,
          confirmPassword,
        },
      });

      showToast({
        tone: "success",
        title: "Verification code sent",
        description: data.emailDelivery.delivered
          ? "Check your inbox for the 6-digit OTP code."
          : "Development mode: check the API server terminal logs for your 6-digit OTP.",
      });

      router.push(
        `/verify-email?email=${encodeURIComponent(data.email)}&provider=${data.emailDelivery.provider}`,
      );
    } catch (error) {
      if (error instanceof ApiClientError) {
        const firstDetail = error.details?.[0]?.message;
        setFormError(firstDetail ?? error.message);
      } else {
        setFormError("Could not create your account right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto grid max-w-5xl items-start gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5 lg:pt-6">
          <Badge tone="lime">
            <KeyRound className="h-3.5 w-3.5" />
            Quick Student Signup
          </Badge>
          <h1 className="text-4xl font-semibold tracking-tight text-[#171717]">
            Join CampusOS in under a minute.
          </h1>
          <p className="text-base leading-relaxed text-[#57534E]">
            Sign up with Google or enter your college email and password to verify with a 6-digit
            OTP code and join your campus workspace.
          </p>

          <Card tone="lavender" padding="md">
            <div className="flex items-start gap-3">
              <SparkSticker className="h-8 w-8 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#171717]">No long setup forms</p>
                <p className="mt-1 text-xs leading-relaxed text-[#44403C]">
                  Recognized college emails are matched automatically, while personal Gmail sign-ins
                  let you select your college and start using CampusOS right away.
                </p>
              </div>
            </div>
          </Card>

          <div className="flex items-center gap-2.5 px-1 text-xs text-[#57534E]">
            <MailCheck className="h-4 w-4 text-[#2F5200]" />
            <span>Authentication and college membership verification remain separate.</span>
          </div>
        </div>

        <Card className="lg:col-span-7" padding="lg">
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-[#171717]">Create your student account</h2>
              <p className="mt-1 text-sm text-[#57534E]">
                Already verified?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#171717] underline underline-offset-4"
                >
                  Log in
                </Link>
              </p>
            </div>

            {displayedError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
              >
                {displayedError}
              </div>
            )}

            <GoogleAuthButton mode="signup" nextPath={safeNext} disabled={submitting} />

            <OAuthDivider />

            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
              <FormField
                id="signup-email"
                label="College email address"
                helperText="Use your college email address so CampusOS can match your campus."
              >
                <Input
                  id="signup-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@bpitindia.com"
                  autoComplete="email"
                  required
                />
              </FormField>

              <FormField
                id="signup-password"
                label="Password"
                helperText="At least 8 characters, including a letter and a number."
              >
                <Input
                  id="signup-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </FormField>

              <FormField id="signup-confirm-password" label="Confirm password">
                <Input
                  id="signup-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </FormField>

              <Button
                type="submit"
                variant="lime"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                Continue to OTP verification
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="flex-1 bg-[#FAFAF8]" />}>
      <SignupFormContent />
    </Suspense>
  );
}
