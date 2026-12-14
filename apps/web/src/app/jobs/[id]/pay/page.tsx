import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { JobPaymentClient } from "@/components/payments/JobPaymentClient";
import type { JobPaymentOverviewResponse } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { getServerAuth } from "@/lib/server-auth";

export const metadata: Metadata = {
  title: "Job Payment (Sandbox)",
};

interface JobPayPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order_id?: string }>;
}

async function getInitialPaymentOverview(
  jobId: string,
): Promise<JobPaymentOverviewResponse | null> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
    if (!cookieHeader) {
      return null;
    }

    const apiBase = (process.env.API_INTERNAL_URL || publicEnv.NEXT_PUBLIC_API_URL).replace(
      /\/$/,
      "",
    );
    const res = await fetch(`${apiBase}/api/payments/jobs/${encodeURIComponent(jobId)}`, {
      headers: {
        Cookie: cookieHeader,
        "X-CampusOS-Request": "1",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return null;
    }

    return (await res.json()) as JobPaymentOverviewResponse;
  } catch {
    return null;
  }
}

export default async function JobPayPage({ params, searchParams }: JobPayPageProps) {
  const { id } = await params;
  const [resolvedSearch, auth, initialOverview] = await Promise.all([
    searchParams,
    getServerAuth(),
    getInitialPaymentOverview(id),
  ]);

  if (!auth) {
    redirect(`/login?next=${encodeURIComponent(`/jobs/${id}/pay`)}`);
  }

  const returnedOrderId = resolvedSearch.order_id?.trim() || null;

  return (
    <JobPaymentClient
      jobId={id}
      initialOverview={initialOverview}
      returnedOrderId={returnedOrderId}
    />
  );
}
