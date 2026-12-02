"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest } from "@/lib/api";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!token) {
      setErrorMsg("Reset token is missing. Please request a new password reset link.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest<{ message: string }>("/api/auth/reset-password", {
        method: "POST",
        body: { token, newPassword },
      });
      showToast({
        tone: "success",
        title: "Password reset",
        description: "You can now log in with your new password.",
      });
      router.push("/login");
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMsg(error.details?.[0]?.message ?? error.message);
      } else {
        setErrorMsg("Could not reset password. The link may have expired.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md">
        <Card padding="lg">
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[#171717]">
                Choose a new password
              </h1>
              <p className="mt-1.5 text-sm text-[#57534E]">
                Resetting your password signs out any existing active sessions.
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

            <FormField
              id="reset-password"
              label="New password"
              helperText="At least 8 characters, including a letter and a number."
            >
              <Input
                id="reset-password"
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="Enter new password"
                autoComplete="new-password"
                required
                minLength={8}
              />
            </FormField>

            <FormField id="reset-confirm-password" label="Confirm new password">
              <Input
                id="reset-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                required
                minLength={8}
              />
            </FormField>

            <Button type="submit" variant="lime" size="lg" loading={submitting} className="w-full">
              <KeyRound className="h-4 w-4" />
              Update password
            </Button>

            <div className="pt-1 text-center">
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-[#57534E] underline underline-offset-4 hover:text-[#171717]"
              >
                Need a fresh reset link?
              </Link>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex-1 bg-[#FAFAF8]" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
