"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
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
import { ApiClientError, apiRequest, type AuthSessionData } from "@/lib/api";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuth } = useAuth();
  const { showToast } = useToast();

  const rawNext = searchParams.get("next");
  const initialEmail = searchParams.get("email")?.trim() ?? "";
  const oauthError = getGoogleOAuthErrorMessage(searchParams.get("oauth_error"));
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailVerifyFor, setNeedsEmailVerifyFor] = useState<string | null>(null);

  const safeNext = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;
  const displayedError = errorMsg ?? oauthError;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setNeedsEmailVerifyFor(null);
    setSubmitting(true);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const data = await apiRequest<AuthSessionData>("/api/auth/login", {
        method: "POST",
        body: {
          email: normalizedEmail,
          password,
        },
      });

      setAuth(data);
      showToast({
        tone: "success",
        title: `Welcome back, ${data.profile?.fullName ?? "Student"}`,
      });

      if (!data.user.emailVerifiedAt) {
        router.push(`/verify-email?email=${encodeURIComponent(data.user.email)}`);
      } else if (data.memberships.length === 0) {
        router.push(safeNext ? `/onboarding?next=${encodeURIComponent(safeNext)}` : "/onboarding");
      } else if (safeNext) {
        router.push(safeNext);
      } else {
        router.push("/");
      }
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.code === "EMAIL_NOT_VERIFIED") {
          setNeedsEmailVerifyFor(normalizedEmail);
        }
        setErrorMsg(error.message);
      } else {
        setErrorMsg("Unable to sign in right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1 text-xs font-medium text-[#57534E]">
            <SparkSticker className="h-4 w-4" />
            <span>Welcome back</span>
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#171717]">
            Log in to CampusOS
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Pick up right where you left off with your campus profile.
          </p>
        </div>

        <Card padding="lg">
          <div className="space-y-4">
            {displayedError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
              >
                <p>{displayedError}</p>
                {needsEmailVerifyFor && (
                  <Link
                    href={`/verify-email?email=${encodeURIComponent(needsEmailVerifyFor)}`}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#171717] underline underline-offset-4"
                  >
                    Enter OTP verification code
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            )}

            <GoogleAuthButton mode="login" nextPath={safeNext} disabled={submitting} />

            <OAuthDivider />

            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
              <FormField id="login-email" label="Email address">
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@college.edu"
                  autoComplete="email"
                  required
                />
              </FormField>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="text-sm font-medium text-[#171717]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                className="w-full mt-2"
              >
                Log in
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </div>

          <div className="mt-6 border-t border-[#F4F3EF] pt-4 text-center text-sm text-[#57534E]">
            New to CampusOS?{" "}
            <Link
              href="/signup"
              className="font-semibold text-[#171717] underline underline-offset-4"
            >
              Create a student account
            </Link>
          </div>
        </Card>

        <div className="flex justify-center">
          <Badge tone="neutral">Protected by Argon2id & HttpOnly sessions</Badge>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex-1 bg-[#FAFAF8]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
