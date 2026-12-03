"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CollegeSelector } from "@/components/CollegeSelector";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { SparkSticker } from "@/components/ui/Illustrations";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type AuthSessionData,
  type CollegeSummary,
  type EmailDeliveryInfo,
} from "@/lib/api";

interface RegisterResponse extends AuthSessionData {
  emailDelivery: EmailDeliveryInfo;
}

export default function SignupPage() {
  const router = useRouter();
  const { setAuth } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedCollege, setSelectedCollege] = useState<CollegeSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!selectedCollege) {
      setFormError("Please select your college before creating your account.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest<RegisterResponse>("/api/auth/register", {
        method: "POST",
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          collegeId: selectedCollege.id,
        },
      });

      setAuth({
        user: data.user,
        profile: data.profile,
        memberships: data.memberships,
      });

      showToast({
        tone: "success",
        title: "Account created",
        description: data.emailDelivery.delivered
          ? "Check your inbox for your verification link."
          : "Development mode: check the API console for your verification link.",
      });

      router.push(`/verify-email?provider=${data.emailDelivery.provider}`);
      router.refresh();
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
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto grid max-w-5xl items-start gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5 lg:pt-6">
          <Badge tone="lime">
            <Sparkles className="h-3.5 w-3.5" />
            Student Signup
          </Badge>
          <h1 className="text-4xl font-semibold tracking-tight text-[#171717]">
            Join your campus on CampusOS.
          </h1>
          <p className="text-base leading-relaxed text-[#57534E]">
            Create your student account, verify your email address, and set up a profile made for
            real campus connections.
          </p>

          <Card tone="lavender" padding="md">
            <div className="flex items-start gap-3">
              <SparkSticker className="h-8 w-8 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#171717]">
                  Email & college verification stay separate
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#44403C]">
                  Verifying your email confirms your inbox. College verification confirms campus
                  membership through configured college domains or upcoming campus review.
                </p>
              </div>
            </div>
          </Card>
        </div>

        <Card className="lg:col-span-7" padding="lg">
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
            <div>
              <h2 className="text-xl font-semibold text-[#171717]">Create your account</h2>
              <p className="mt-1 text-sm text-[#57534E]">
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#171717] underline underline-offset-4"
                >
                  Log in
                </Link>
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#FDC7C7] bg-[#FFE7E7] px-4 py-3 text-sm font-medium text-[#7F1D1D]"
              >
                {formError}
              </div>
            )}

            <FormField id="signup-name" label="Full name">
              <Input
                id="signup-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="e.g. Aarav Sharma"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
              />
            </FormField>

            <FormField
              id="signup-email"
              label="Email address"
              helperText="Use your college email if available, or your personal email to get started."
            >
              <Input
                id="signup-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@college.edu"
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

            <div className="pt-1">
              <CollegeSelector
                selectedCollegeId={selectedCollege?.id ?? ""}
                onSelect={setSelectedCollege}
                onClear={() => setSelectedCollege(null)}
              />
            </div>

            <Button type="submit" variant="lime" size="lg" loading={submitting} className="w-full">
              Create account & verify email
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
