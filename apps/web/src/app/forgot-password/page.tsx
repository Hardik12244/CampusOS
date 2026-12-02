"use client";

import { ArrowLeft, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { EnvelopeSticker } from "@/components/ui/Illustrations";
import { Input } from "@/components/ui/Input";
import { ApiClientError, apiRequest } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const data = await apiRequest<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: { email: email.trim() },
      });
      setSubmittedMessage(data.message);
    } catch (error) {
      setErrorMsg(
        error instanceof ApiClientError
          ? error.message
          : "Unable to process password reset right now.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        <Card padding="lg">
          {submittedMessage ? (
            <div className="space-y-4 text-center">
              <div className="flex justify-center">
                <EnvelopeSticker className="h-20 w-20" />
              </div>
              <h1 className="text-2xl font-semibold text-[#171717]">Check your email</h1>
              <p className="text-sm leading-relaxed text-[#57534E]">{submittedMessage}</p>
              <div className="pt-2">
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#171717] px-6 text-sm font-medium text-white hover:bg-[#2a2a2a]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to log in
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[#171717]">
                  Forgot your password?
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
                  Enter your account email and we will send a single-use password reset link.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
                >
                  {errorMsg}
                </div>
              )}

              <FormField id="forgot-email" label="Email address">
                <Input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@college.edu"
                  autoComplete="email"
                  required
                />
              </FormField>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                <MailCheck className="h-4 w-4" />
                Send reset link
              </Button>

              <div className="pt-2 text-center">
                <Link
                  href="/login"
                  className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
                >
                  Return to log in
                </Link>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
