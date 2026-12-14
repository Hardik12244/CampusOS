"use client";

import {
  AlertTriangle,
  Bell,
  CheckCheck,
  FileCheck2,
  Gavel,
  IndianRupee,
  Loader2,
  MessageSquare,
  RotateCcw,
  Star,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime } from "@/components/RealtimeProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  type NotificationItem,
  type NotificationType,
  type NotificationsListResponse,
} from "@/lib/api";
import { formatRelativeTime } from "@/lib/assignments";

function getNotificationVisual(type: NotificationType) {
  switch (type) {
    case "NEW_MESSAGE":
      return { icon: MessageSquare, label: "Message", tone: "sky" as const };
    case "BID_RECEIVED":
    case "BID_ACCEPTED":
      return { icon: Gavel, label: "Proposal", tone: "lime" as const };
    case "BID_REJECTED":
      return { icon: Gavel, label: "Declined", tone: "neutral" as const };
    case "BUDGET_UPDATED":
      return { icon: IndianRupee, label: "Budget", tone: "butter" as const };
    case "DELIVERABLE_SUBMITTED":
    case "JOB_COMPLETED":
      return { icon: FileCheck2, label: "Delivery", tone: "lime" as const };
    case "REVISION_REQUESTED":
      return { icon: RotateCcw, label: "Revision", tone: "butter" as const };
    case "CANCELLATION_REQUESTED":
    case "JOB_CANCELLED":
    case "CANCELLATION_REJECTED":
      return { icon: AlertTriangle, label: "Cancellation", tone: "lavender" as const };
    case "REVIEW_RECEIVED":
      return { icon: Star, label: "Review", tone: "butter" as const };
    case "READY_FOR_HANDOVER":
    case "HANDOVER_SCHEDULED":
    case "HANDOVER_CONFIRMATION_SUBMITTED":
      return { icon: IndianRupee, label: "Handover", tone: "lime" as const };
    case "AMENDMENT_PROPOSED":
    case "AMENDMENT_RESPONDED":
      return { icon: Bell, label: "Amendment", tone: "lavender" as const };
    case "DISPUTE_OPENED":
    case "DISPUTE_RESPONSE_ADDED":
      return { icon: AlertTriangle, label: "Dispute", tone: "butter" as const };
    case "WARNING_ISSUED":
      return { icon: AlertTriangle, label: "Warning", tone: "coral" as const };
    case "DISPUTE_RESOLVED":
      return { icon: FileCheck2, label: "Resolved", tone: "sky" as const };
    case "DEADLINE_REMINDER":
      return { icon: Bell, label: "Deadline", tone: "butter" as const };
    default:
      return { icon: Bell, label: "Update", tone: "neutral" as const };
  }
}

export function NotificationsPageClient({
  initialData,
}: {
  initialData?: NotificationsListResponse | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { unreadNotificationCount, markNotificationRead, markAllNotificationsRead, subscribe } =
    useRealtime();

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    initialData?.notifications ?? [],
  );
  const [hasMore, setHasMore] = useState(initialData?.pagination.hasMore ?? false);
  const [loadedFilterKey, setLoadedFilterKey] = useState<string | null>(initialData ? "all" : null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const skipInitialFetchRef = useRef(Boolean(initialData));

  const filterKey = unreadOnly ? "unread" : "all";
  const loading = loadedFilterKey !== filterKey || loadingMore;

  useEffect(() => {
    if (skipInitialFetchRef.current && filterKey === "all") {
      skipInitialFetchRef.current = false;
      return;
    }
    skipInitialFetchRef.current = false;
    let cancelled = false;
    const params = new URLSearchParams({
      page: "1",
      limit: "20",
    });
    if (unreadOnly) {
      params.set("unreadOnly", "true");
    }

    void apiRequest<NotificationsListResponse>(`/api/notifications?${params.toString()}`)
      .then((data) => {
        if (cancelled) {
          return;
        }
        setNotifications(data.notifications);
        setHasMore(data.pagination.hasMore);
        setPage(1);
        setLoadedFilterKey(filterKey);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setLoadedFilterKey(filterKey);
        showToast({
          tone: "error",
          title: "Could not load notifications",
          description: error instanceof ApiClientError ? error.message : "Please try refreshing.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [unreadOnly, filterKey, showToast]);

  const loadMoreNotifications = useCallback(async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: "20",
      });
      if (unreadOnly) {
        params.set("unreadOnly", "true");
      }
      const data = await apiRequest<NotificationsListResponse>(
        `/api/notifications?${params.toString()}`,
      );
      setNotifications((prev) => [...prev, ...data.notifications]);
      setHasMore(data.pagination.hasMore);
      setPage(nextPage);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not load notifications",
        description: error instanceof ApiClientError ? error.message : "Please try refreshing.",
      });
    } finally {
      setLoadingMore(false);
    }
  }, [page, unreadOnly, showToast]);

  useEffect(() => {
    return subscribe("notification:new", ({ notification }) => {
      setNotifications((prev) => {
        const filtered = prev.filter((n) => n.id !== notification.id);
        return [notification, ...filtered];
      });
    });
  }, [subscribe]);

  async function handleNotificationClick(item: NotificationItem) {
    if (!item.isRead) {
      await markNotificationRead(item.id);
      setNotifications((prev) =>
        prev
          .map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
          .filter((n) => (unreadOnly ? !n.isRead : true)),
      );
    }
    if (item.actionUrl) {
      router.push(item.actionUrl);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setNotifications((prev) =>
        unreadOnly ? [] : prev.map((item) => ({ ...item, isRead: true })),
      );
      showToast({
        tone: "success",
        title: "All notifications marked read",
      });
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#171717]">Notifications</h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Stay on top of bids, deliverables, reviews, and direct messages.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-[#E7E5E0] bg-white p-1">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  !unreadOnly ? "bg-[#171717] text-white" : "text-[#57534E] hover:text-[#171717]"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  unreadOnly ? "bg-[#171717] text-white" : "text-[#57534E] hover:text-[#171717]"
                }`}
              >
                Unread ({unreadNotificationCount})
              </button>
            </div>

            {unreadNotificationCount > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={markingAll}
                onClick={() => void handleMarkAllRead()}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </Button>
            )}
          </div>
        </div>

        <Card padding="none" className="overflow-hidden">
          {loading && notifications.length === 0 ? (
            <div className="flex items-center justify-center py-16 text-sm text-[#78716C]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading notifications...
            </div>
          ) : notifications.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8]">
                <Bell className="h-5 w-5 text-[#57534E]" />
              </div>
              <p className="mt-3 text-base font-semibold text-[#171717]">
                {unreadOnly ? "No unread notifications" : "No notifications yet"}
              </p>
              <p className="mt-1 text-sm text-[#78716C]">
                {unreadOnly
                  ? "You are completely caught up on unread alerts."
                  : "Notifications for bids, job activity, and messages will show up here."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F0EFEA]">
              {notifications.map((item) => {
                const visual = getNotificationVisual(item.type);
                const Icon = visual.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleNotificationClick(item)}
                    className={`flex w-full cursor-pointer items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-[#FAFAF8] ${
                      item.isRead ? "bg-white" : "bg-[#FAFDF2]"
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border ${
                        item.isRead
                          ? "border-[#E7E5E0] bg-[#FAFAF8] text-[#57534E]"
                          : "border-[#C8F36A] bg-[#ECFAD0] text-[#171717]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#171717]">{item.title}</p>
                          <Badge tone={visual.tone}>{visual.label}</Badge>
                          {!item.isRead && (
                            <span
                              className="h-2 w-2 rounded-full bg-[#171717]"
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <span className="text-xs text-[#78716C]">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#57534E]">{item.body}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {hasMore && (
            <div className="border-t border-[#F0EFEA] bg-[#FAFAF8] px-5 py-3 text-center">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={loadingMore}
                onClick={() => void loadMoreNotifications()}
              >
                Load more
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
