import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { getServerAuth } from "@/lib/server-auth";

export default async function OnboardingPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/onboarding");
  }

  return <OnboardingWizard initialAuth={auth} />;
}
