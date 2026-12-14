import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MakerEarningsClient } from "@/components/payments/MakerEarningsClient";
import type { MakerEarningsResponse } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { getServerAuth } from "@/lib/server-auth";

export const metadata: Metadata = {
  title: "Earnings & Payouts",
};

async function getInitialEarnings(): Promise<MakerEarningsResponse | null> {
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
    const res = await fetch(`${apiBase}/api/payments/earnings`, {
      headers: {
        Cookie: cookieHeader,
        "X-CampusOS-Request": "1",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return null;
    }

    return (await res.json()) as MakerEarningsResponse;
  } catch {
    return null;
  }
}

export default async function EarningsPage() {
  const [auth, initialData] = await Promise.all([getServerAuth(), getInitialEarnings()]);
  if (!auth) {
    redirect("/login?next=/earnings");
  }

  return <MakerEarningsClient initialData={initialData} />;
}
