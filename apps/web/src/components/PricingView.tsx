"use client";

import { CheckCircle2, Info, Sparkles, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  apiRequest,
  type MonetisationOverviewResponse,
  type MyMonetisationResponse,
  type PlanDefinitionItem,
} from "@/lib/api";

function formatPlanPrice(plan: PlanDefinitionItem): string {
  if (plan.billingKind === "FREE") {
    return "₹0";
  }
  if (plan.pricePaise === null || plan.pricePaise === undefined) {
    return "Price TBD";
  }
  return `₹${(plan.pricePaise / 100).toFixed(plan.pricePaise % 100 === 0 ? 0 : 2)}`;
}

export function PricingView({
  initialOverview,
}: {
  initialOverview: MonetisationOverviewResponse;
}) {
  const { auth } = useAuth();
  const [overview] = useState<MonetisationOverviewResponse>(initialOverview);
  const [myState, setMyState] = useState<MyMonetisationResponse | null>(null);

  useEffect(() => {
    if (!auth) {
      return;
    }
    let cancelled = false;
    void apiRequest<MyMonetisationResponse>("/api/monetisation/me")
      .then((res) => {
        if (!cancelled) setMyState(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const effectiveMyState = auth ? myState : null;

  const clientPlans = overview.plans.filter((p) => p.roleScope === "CLIENT");
  const makerPlans = overview.plans.filter((p) => p.roleScope === "MAKER");

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-[#E7E5E0] bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#C8F36A]/45 px-3 py-1 text-xs font-semibold text-[#171717]">
              <Sparkles className="h-3.5 w-3.5" />
              {overview.config.freeLaunchActive
                ? "FREE LAUNCH ACTIVE — PAID PLANS DISABLED"
                : "PLANS & PRICING ACTIVE"}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#171717] sm:text-4xl">
              Simple, transparent plans for campus students
            </h1>
            <p className="text-sm leading-relaxed text-[#57534E] sm:text-base">
              During the CampusOS initial launch, everyone gets unrestricted access on the Free
              tier. Assignments are settled directly between students via UPI or cash during
              in-person handover — CampusOS takes <strong>0% commission</strong> on assignment work.
            </p>
          </div>
          {auth ? (
            <Link href="/settings/account">
              <Button variant="secondary" size="sm">
                View my membership
              </Button>
            </Link>
          ) : (
            <Link href="/register">
              <Button size="sm">Get started free</Button>
            </Link>
          )}
        </div>

        {effectiveMyState && (
          <div className="mt-6 grid gap-3 rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] p-4 sm:grid-cols-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                  Your Client Plan
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#171717]">
                  {effectiveMyState.activeClientSubscription?.plan.name ??
                    "Client Free Launch Plan"}
                </p>
                <p className="mt-0.5 text-xs text-[#57534E]">
                  Effective request fee: ₹
                  {(effectiveMyState.entitlements.effectiveRequestFeePaise / 100).toFixed(0)} per
                  request
                </p>
              </div>
              <Badge tone="lime">Active</Badge>
            </div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                  Your Maker Plan
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#171717]">
                  {effectiveMyState.activeMakerSubscription?.plan.name ?? "Maker Free Launch Plan"}
                </p>
                <p className="mt-0.5 text-xs text-[#57534E]">
                  {effectiveMyState.entitlements.unlimitedBids
                    ? "Unlimited bids active during Free Launch"
                    : "Membership required"}
                </p>
              </div>
              <Badge tone="lime">Active</Badge>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-[#171717]" />
          <h2 className="text-xl font-bold text-[#171717]">
            For Clients (Students Posting Requests)
          </h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {clientPlans.map((plan) => {
            const isFree = plan.billingKind === "FREE";
            return (
              <Card
                key={plan.id}
                className={isFree ? "border-[#171717]/25 bg-white" : "bg-[#FAFAF8]"}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-[#171717]">{plan.name}</h3>
                    <p className="mt-1 text-xs text-[#57534E]">{plan.description}</p>
                  </div>
                  <Badge tone={isFree ? "lime" : "neutral"}>
                    {isFree
                      ? "Current Active Tier"
                      : plan.isAvailableForPurchase
                        ? "Available"
                        : "Future Tier · Disabled"}
                  </Badge>
                </div>

                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight text-[#171717]">
                    {formatPlanPrice(plan)}
                  </span>
                  <span className="text-xs text-[#57534E]">
                    {isFree
                      ? "during launch"
                      : plan.pricePaise === null
                        ? "per new assignment request (pricing to be finalized before paid launch)"
                        : "per new assignment request (never per bid/chat)"}
                  </span>
                </div>

                <ul className="mt-5 space-y-2.5 text-sm text-[#171717]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4D7C0F]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 border-t border-[#E7E5E0] pt-4">
                  {isFree ? (
                    <p className="text-xs font-medium text-[#4D7C0F]">
                      Automatically active for all verified CampusOS students.
                    </p>
                  ) : (
                    <Button variant="secondary" disabled className="w-full">
                      {plan.pricePaise === null
                        ? "Pricing Not Set · Disabled at Launch"
                        : "Disabled during Free Launch"}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#171717]" />
          <h2 className="text-xl font-bold text-[#171717]">
            For Makers (Students Completing Assignments)
          </h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {makerPlans.map((plan) => {
            const isFree = plan.billingKind === "FREE";
            return (
              <Card
                key={plan.id}
                className={isFree ? "border-[#171717]/25 bg-white" : "bg-[#FAFAF8]"}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-[#171717]">{plan.name}</h3>
                    <p className="mt-1 text-xs text-[#57534E]">{plan.description}</p>
                  </div>
                  <Badge tone={isFree ? "lime" : "lavender"}>
                    {isFree
                      ? "Current Active Tier"
                      : plan.isAvailableForPurchase
                        ? "Available"
                        : "Future Tier · Disabled"}
                  </Badge>
                </div>

                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-3xl font-bold tracking-tight text-[#171717]">
                    {formatPlanPrice(plan)}
                  </span>
                  <span className="text-xs text-[#57534E]">
                    {isFree
                      ? "unlimited bids during launch"
                      : plan.pricePaise === null
                        ? "per 7-day pass (pricing to be finalized before paid launch)"
                        : "per 7-day unlimited membership"}
                  </span>
                </div>

                <ul className="mt-5 space-y-2.5 text-sm text-[#171717]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4D7C0F]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 border-t border-[#E7E5E0] pt-4">
                  {isFree ? (
                    <p className="text-xs font-medium text-[#4D7C0F]">
                      Automatically active for all verified makers — no artificial bid caps.
                    </p>
                  ) : (
                    <Button variant="secondary" disabled className="w-full">
                      {plan.pricePaise === null
                        ? "Pricing Not Set · Disabled at Launch"
                        : "Disabled during Free Launch"}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-[#E7E5E0] bg-[#DCEEFF]/40 p-4 text-xs leading-relaxed text-[#171717]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
        <p>
          <strong>Direct student-to-student settlement note:</strong> Client assignment payments to
          Makers happen directly offline via UPI or cash upon physical handover. Offline payments
          are self-reported by both participants through CampusOS handover confirmations and cannot
          be independently verified by CampusOS.
        </p>
      </div>
    </div>
  );
}
