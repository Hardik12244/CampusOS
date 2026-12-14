import { PricingView } from "@/components/PricingView";
import type { MonetisationOverviewResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

async function loadPricingOverview(): Promise<MonetisationOverviewResponse> {
  const apiBase =
    process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  const res = await fetch(`${apiBase}/api/monetisation/overview`, {
    cache: "no-store",
  });
  if (!res.ok) {
    return {
      config: {
        launchModeEnabled: false,
        freeLaunchActive: true,
        clientRequestFeePaise: null,
        makerWeeklyPricePaise: null,
        notes: "Initial free launch active.",
        updatedAt: new Date().toISOString(),
      },
      plans: [],
    };
  }
  return (await res.json()) as MonetisationOverviewResponse;
}

export default async function PricingPage() {
  const initialOverview = await loadPricingOverview();
  return <PricingView initialOverview={initialOverview} />;
}
