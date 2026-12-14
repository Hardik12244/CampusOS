import { cookies } from "next/headers";
import { cache } from "react";
import type {
  AssignmentRequestItem,
  AssignmentsListResponse,
  AuthSessionData,
  ConversationsListResponse,
  JobAgreementItem,
  JobDetailsResponse,
  JobsListResponse,
  MessagesListResponse,
  NotificationsListResponse,
  PublicStudentProfile,
} from "./api";
import { publicEnv } from "./env";

function getServerApiBase(): string {
  return (process.env.API_INTERNAL_URL || publicEnv.NEXT_PUBLIC_API_URL).replace(/\/$/, "");
}

const getCookieHeader = cache(async (): Promise<string> => {
  const cookieStore = await cookies();
  return cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
});

async function serverApiGet<T>(
  pathname: string,
  extraHeaders?: Record<string, string>,
): Promise<{ status: number; data: T | null }> {
  const cookieHeader = await getCookieHeader();
  if (!cookieHeader) {
    return { status: 401, data: null };
  }

  try {
    const response = await fetch(`${getServerApiBase()}${pathname}`, {
      method: "GET",
      headers: {
        Cookie: cookieHeader,
        "X-CampusOS-Request": "1",
        ...extraHeaders,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return { status: response.status, data: null };
    }

    return { status: response.status, data: (await response.json()) as T };
  } catch {
    return { status: 500, data: null };
  }
}

export const getServerAuth = cache(async (): Promise<AuthSessionData | null> => {
  const res = await serverApiGet<AuthSessionData>("/api/auth/me");
  if (!res.data) {
    return null;
  }
  return res.data.user.emailVerifiedAt ? res.data : null;
});

export const getServerPublicProfile = cache(
  async (
    username: string,
  ): Promise<{ profile: PublicStudentProfile | null; unauthorized: boolean }> => {
    const res = await serverApiGet<{ profile: PublicStudentProfile }>(
      `/api/profiles/${encodeURIComponent(username)}`,
    );
    if (res.status === 401) {
      return { profile: null, unauthorized: true };
    }
    return { profile: res.data?.profile ?? null, unauthorized: false };
  },
);

export const getServerAssignmentRequest = cache(
  async (
    requestId: string,
  ): Promise<{
    request: AssignmentRequestItem | null;
    unauthorized: boolean;
    forbidden: boolean;
  }> => {
    const res = await serverApiGet<{ request: AssignmentRequestItem }>(
      `/api/assignment-requests/${encodeURIComponent(requestId)}`,
    );
    if (res.status === 401) {
      return { request: null, unauthorized: true, forbidden: false };
    }
    if (res.status === 403) {
      return { request: null, unauthorized: false, forbidden: true };
    }
    return { request: res.data?.request ?? null, unauthorized: false, forbidden: false };
  },
);

export const getServerAgreement = cache(
  async (
    agreementId: string,
  ): Promise<{ agreement: JobAgreementItem | null; unauthorized: boolean }> => {
    const res = await serverApiGet<{ agreement: JobAgreementItem }>(
      `/api/agreements/${encodeURIComponent(agreementId)}`,
    );
    if (res.status === 401) {
      return { agreement: null, unauthorized: true };
    }
    return { agreement: res.data?.agreement ?? null, unauthorized: false };
  },
);

export const getServerJobDetails = cache(
  async (jobId: string): Promise<{ details: JobDetailsResponse | null; unauthorized: boolean }> => {
    const res = await serverApiGet<JobDetailsResponse>(`/api/jobs/${encodeURIComponent(jobId)}`);
    if (res.status === 401) {
      return { details: null, unauthorized: true };
    }
    return { details: res.data, unauthorized: false };
  },
);

export const getServerInitialAssignments = cache(
  async (collegeId?: string): Promise<AssignmentsListResponse | null> => {
    const res = await serverApiGet<AssignmentsListResponse>(
      "/api/assignment-requests?sort=newest&page=1&limit=12",
      collegeId ? { "X-CampusOS-College-Id": collegeId } : undefined,
    );
    return res.data;
  },
);

export const getServerInitialMyJobs = cache(
  async (collegeId?: string): Promise<JobsListResponse | null> => {
    const res = await serverApiGet<JobsListResponse>(
      "/api/jobs?role=ALL&status=ALL&page=1&limit=12",
      collegeId ? { "X-CampusOS-College-Id": collegeId } : undefined,
    );
    return res.data;
  },
);

export const getServerInitialNotifications = cache(
  async (): Promise<NotificationsListResponse | null> => {
    const res = await serverApiGet<NotificationsListResponse>("/api/notifications?page=1&limit=20");
    return res.data;
  },
);

export const getServerInitialConversations = cache(
  async (): Promise<ConversationsListResponse | null> => {
    const res = await serverApiGet<ConversationsListResponse>(
      "/api/messages/conversations?type=ALL&limit=40",
    );
    return res.data;
  },
);

export const getServerInitialMessages = cache(
  async (conversationId: string): Promise<MessagesListResponse | null> => {
    const res = await serverApiGet<MessagesListResponse>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages?limit=40`,
    );
    return res.data;
  },
);
