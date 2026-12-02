import { cookies } from "next/headers";
import type { AuthSessionData, PublicStudentProfile } from "./api";
import { publicEnv } from "./env";

function getServerApiBase(): string {
  return (process.env.API_INTERNAL_URL || publicEnv.NEXT_PUBLIC_API_URL).replace(/\/$/, "");
}

export async function getServerAuth(): Promise<AuthSessionData | null> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    if (!cookieHeader) {
      return null;
    }

    const response = await fetch(`${getServerApiBase()}/api/auth/me`, {
      method: "GET",
      headers: {
        Cookie: cookieHeader,
        "X-CampusOS-Request": "1",
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as AuthSessionData;
  } catch {
    return null;
  }
}

export async function getServerPublicProfile(
  username: string,
): Promise<{ profile: PublicStudentProfile | null; unauthorized: boolean }> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    if (!cookieHeader) {
      return { profile: null, unauthorized: true };
    }

    const response = await fetch(
      `${getServerApiBase()}/api/profiles/${encodeURIComponent(username)}`,
      {
        method: "GET",
        headers: {
          Cookie: cookieHeader,
          "X-CampusOS-Request": "1",
        },
        cache: "no-store",
      },
    );

    if (response.status === 401) {
      return { profile: null, unauthorized: true };
    }

    if (!response.ok) {
      return { profile: null, unauthorized: false };
    }

    const data = (await response.json()) as { profile: PublicStudentProfile };
    return { profile: data.profile, unauthorized: false };
  } catch {
    return { profile: null, unauthorized: false };
  }
}
