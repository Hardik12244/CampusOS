import { redirect } from "next/navigation";
import { CollegeOnboardingClient } from "@/components/CollegeOnboardingClient";
import { getServerAuth } from "@/lib/server-auth";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const auth = await getServerAuth();
  const params = await searchParams;
  const rawNext = params.next;
  const safeNext = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;

  if (!auth) {
    redirect(
      safeNext
        ? `/login?next=${encodeURIComponent(`/onboarding?next=${safeNext}`)}`
        : "/login?next=/onboarding",
    );
  }

  if (auth.memberships.length > 0) {
    redirect(safeNext ?? "/");
  }

  return <CollegeOnboardingClient initialAuth={auth} nextPath={safeNext} />;
}
