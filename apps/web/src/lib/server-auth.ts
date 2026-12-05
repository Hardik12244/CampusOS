import { cookies } from "next/headers";
import type {
  AssignmentRequestItem,
  AuthSessionData,
  JobAgreementItem,
  JobDetailsResponse,
  PublicStudentProfile,
} from "./api";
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

    const session = (await response.json()) as AuthSessionData;
    return session.user.emailVerifiedAt ? session : null;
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

export async function getServerAssignmentRequest(
  requestId: string,
): Promise<{ request: AssignmentRequestItem | null; unauthorized: boolean; forbidden: boolean }> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    if (!cookieHeader) {
      return { request: null, unauthorized: true, forbidden: false };
    }

    const response = await fetch(
      `${getServerApiBase()}/api/assignment-requests/${encodeURIComponent(requestId)}`,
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
      return { request: null, unauthorized: true, forbidden: false };
    }
    if (response.status === 403) {
      return { request: null, unauthorized: false, forbidden: true };
    }
    if (!response.ok) {
      return { request: null, unauthorized: false, forbidden: false };
    }

    const data = (await response.json()) as { request: AssignmentRequestItem };
    return { request: data.request, unauthorized: false, forbidden: false };
  } catch {
    return { request: null, unauthorized: false, forbidden: false };
  }
}

export async function getServerAgreement(
  agreementId: string,
): Promise<{ agreement: JobAgreementItem | null; unauthorized: boolean }> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    if (!cookieHeader) {
      return { agreement: null, unauthorized: true };
    }

    const response = await fetch(
      `${getServerApiBase()}/api/agreements/${encodeURIComponent(agreementId)}`,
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
      return { agreement: null, unauthorized: true };
    }
    if (!response.ok) {
      return { agreement: null, unauthorized: false };
    }

    const data = (await response.json()) as { agreement: JobAgreementItem };
    return { agreement: data.agreement, unauthorized: false };
  } catch {
    return { agreement: null, unauthorized: false };
  }
}

export async function getServerJobDetails(
  jobId: string,
): Promise<{ details: JobDetailsResponse | null; unauthorized: boolean }> {
  try {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");

    if (!cookieHeader) {
      return { details: null, unauthorized: true };
    }

    const response = await fetch(`${getServerApiBase()}/api/jobs/${encodeURIComponent(jobId)}`, {
      method: "GET",
      headers: {
        Cookie: cookieHeader,
        "X-CampusOS-Request": "1",
      },
      cache: "no-store",
    });

    if (response.status === 401) {
      return { details: null, unauthorized: true };
    }
    if (!response.ok) {
      return { details: null, unauthorized: false };
    }

    const details = (await response.json()) as JobDetailsResponse;
    return { details, unauthorized: false };
  } catch {
    return { details: null, unauthorized: false };
  }
}
