"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "./AuthProvider";
import { useToast } from "./ui/Toast";
import {
  apiRequest,
  type ConversationItem,
  type MessageItem,
  type NotificationItem,
  type NotificationsListResponse,
} from "../lib/api";
import { publicEnv } from "../lib/env";

export interface SocketEventPayloads {
  "message:new": { conversationId: string; message: MessageItem };
  "conversation:updated": { conversation: ConversationItem; message: MessageItem };
  "conversation:read": {
    conversationId: string;
    userId: string;
    lastReadMessageId: string | null;
    lastReadAt: string;
  };
  "notification:new": { notification: NotificationItem; unreadCount: number };
  "bidding:updated": { requestId: string; event: string };
}

type SocketEventName = keyof SocketEventPayloads;
type EventHandler<K extends SocketEventName> = (payload: SocketEventPayloads[K]) => void;

interface RealtimeContextValue {
  isConnected: boolean;
  unreadMessageCount: number;
  unreadNotificationCount: number;
  recentNotifications: NotificationItem[];
  notificationsLoading: boolean;
  refreshUnreadCounts: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;
  focusConversation: (conversationId: string | null) => void;
  joinAssignment: (requestId: string) => void;
  leaveAssignment: (requestId: string) => void;
  subscribe: <K extends SocketEventName>(event: K, handler: EventHandler<K>) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const { showToast } = useToast();
  const userId = auth?.user.id ?? null;

  const [isConnected, setIsConnected] = useState(false);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const listenersRef = useRef<Map<SocketEventName, Set<(payload: unknown) => void>>>(new Map());
  const joinedConversationRef = useRef<string | null>(null);
  const joinedAssignmentRef = useRef<string | null>(null);
  const hasConnectedOnceRef = useRef(false);

  const emitToListeners = useCallback(
    <K extends SocketEventName>(event: K, payload: SocketEventPayloads[K]) => {
      const handlers = listenersRef.current.get(event);
      if (!handlers) {
        return;
      }
      for (const handler of handlers) {
        handler(payload);
      }
    },
    [],
  );

  const refreshUnreadCounts = useCallback(async () => {
    if (!userId) {
      setUnreadMessageCount(0);
      setUnreadNotificationCount(0);
      return;
    }
    try {
      const [msgRes, notifRes] = await Promise.all([
        apiRequest<{ unreadCount: number }>("/api/messages/unread-count"),
        apiRequest<{ unreadCount: number }>("/api/notifications/unread-count"),
      ]);
      setUnreadMessageCount(msgRes.unreadCount);
      setUnreadNotificationCount(notifRes.unreadCount);
    } catch {
      // Ignore transient network errors
    }
  }, [userId]);

  const refreshNotifications = useCallback(async () => {
    if (!userId) {
      setRecentNotifications([]);
      setUnreadNotificationCount(0);
      return;
    }
    setNotificationsLoading(true);
    try {
      const res = await apiRequest<NotificationsListResponse>("/api/notifications?limit=8");
      setRecentNotifications(res.notifications);
      setUnreadNotificationCount(res.unreadCount);
    } catch {
      // Ignore transient network errors
    } finally {
      setNotificationsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    hasConnectedOnceRef.current = false;

    const syncInitialRealtime = async () => {
      setNotificationsLoading(true);
      try {
        const [msgRes, notifRes] = await Promise.all([
          apiRequest<{ unreadCount: number }>("/api/messages/unread-count"),
          apiRequest<NotificationsListResponse>("/api/notifications?limit=8"),
        ]);
        setUnreadMessageCount(msgRes.unreadCount);
        setRecentNotifications(notifRes.notifications);
        setUnreadNotificationCount(notifRes.unreadCount);
      } catch {
        // Ignore transient network errors
      } finally {
        setNotificationsLoading(false);
      }
    };

    const initialTimer = setTimeout(() => {
      void syncInitialRealtime();
    }, 0);

    const socket = io(publicEnv.NEXT_PUBLIC_API_URL, {
      withCredentials: true,
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setIsConnected(true);
      if (joinedConversationRef.current) {
        socket.emit("conversation:join", { conversationId: joinedConversationRef.current });
      }
      if (joinedAssignmentRef.current) {
        socket.emit("assignment:join", { requestId: joinedAssignmentRef.current });
      }
      if (hasConnectedOnceRef.current) {
        void refreshUnreadCounts();
      } else {
        hasConnectedOnceRef.current = true;
      }
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("messaging:unread_count", (payload: { unreadCount: number }) => {
      if (typeof payload?.unreadCount === "number") {
        setUnreadMessageCount(payload.unreadCount);
      }
    });

    socket.on("notification:unread_count", (payload: { unreadCount: number }) => {
      if (typeof payload?.unreadCount === "number") {
        setUnreadNotificationCount(payload.unreadCount);
      }
    });

    socket.on("notification:new", (payload: SocketEventPayloads["notification:new"]) => {
      if (typeof payload?.unreadCount === "number") {
        setUnreadNotificationCount(payload.unreadCount);
      }
      if (payload?.notification) {
        setRecentNotifications((prev) => {
          const filtered = prev.filter((item) => item.id !== payload.notification.id);
          return [payload.notification, ...filtered].slice(0, 8);
        });
        emitToListeners("notification:new", payload);
        if (payload.notification.type !== "NEW_MESSAGE") {
          showToast({
            tone: "info",
            title: payload.notification.title,
            description: payload.notification.body,
          });
        }
      }
    });

    socket.on("message:new", (payload: SocketEventPayloads["message:new"]) => {
      emitToListeners("message:new", payload);
    });

    socket.on("conversation:updated", (payload: SocketEventPayloads["conversation:updated"]) => {
      emitToListeners("conversation:updated", payload);
    });

    socket.on("conversation:read", (payload: SocketEventPayloads["conversation:read"]) => {
      emitToListeners("conversation:read", payload);
    });

    socket.on("bidding:updated", (payload: SocketEventPayloads["bidding:updated"]) => {
      emitToListeners("bidding:updated", payload);
    });

    return () => {
      clearTimeout(initialTimer);
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      setIsConnected(false);
    };
  }, [userId, refreshUnreadCounts, refreshNotifications, emitToListeners, showToast]);

  const markNotificationRead = useCallback(async (notificationId: string) => {
    try {
      const res = await apiRequest<{ notification: NotificationItem; unreadCount: number }>(
        `/api/notifications/${notificationId}/read`,
        { method: "PATCH" },
      );
      setUnreadNotificationCount(res.unreadCount);
      setRecentNotifications((prev) =>
        prev.map((item) => (item.id === notificationId ? res.notification : item)),
      );
    } catch {
      // Ignore error
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      const res = await apiRequest<{ updatedCount: number; unreadCount: number }>(
        "/api/notifications/read-all",
        { method: "POST" },
      );
      setUnreadNotificationCount(res.unreadCount);
      const nowIso = new Date().toISOString();
      setRecentNotifications((prev) =>
        prev.map((item) => ({ ...item, isRead: true, readAt: item.readAt ?? nowIso })),
      );
    } catch {
      // Ignore error
    }
  }, []);

  const joinConversation = useCallback((conversationId: string) => {
    joinedConversationRef.current = conversationId;
    socketRef.current?.emit("conversation:join", { conversationId });
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    if (joinedConversationRef.current === conversationId) {
      joinedConversationRef.current = null;
    }
    socketRef.current?.emit("conversation:leave", { conversationId });
  }, []);

  const focusConversation = useCallback((conversationId: string | null) => {
    socketRef.current?.emit("conversation:focus", { conversationId });
  }, []);

  const joinAssignment = useCallback((requestId: string) => {
    joinedAssignmentRef.current = requestId;
    socketRef.current?.emit("assignment:join", { requestId });
  }, []);

  const leaveAssignment = useCallback((requestId: string) => {
    if (joinedAssignmentRef.current === requestId) {
      joinedAssignmentRef.current = null;
    }
    socketRef.current?.emit("assignment:leave", { requestId });
  }, []);

  const subscribe = useCallback(<K extends SocketEventName>(event: K, handler: EventHandler<K>) => {
    let set = listenersRef.current.get(event);
    if (!set) {
      set = new Set();
      listenersRef.current.set(event, set);
    }
    const wrapped = handler as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }, []);

  const value = useMemo<RealtimeContextValue>(
    () => ({
      isConnected: Boolean(userId && isConnected),
      unreadMessageCount: userId ? unreadMessageCount : 0,
      unreadNotificationCount: userId ? unreadNotificationCount : 0,
      recentNotifications: userId ? recentNotifications : [],
      notificationsLoading: userId ? notificationsLoading : false,
      refreshUnreadCounts,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      joinConversation,
      leaveConversation,
      focusConversation,
      joinAssignment,
      leaveAssignment,
      subscribe,
    }),
    [
      userId,
      isConnected,
      unreadMessageCount,
      unreadNotificationCount,
      recentNotifications,
      notificationsLoading,
      refreshUnreadCounts,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      joinConversation,
      leaveConversation,
      focusConversation,
      joinAssignment,
      leaveAssignment,
      subscribe,
    ],
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error("useRealtime must be used inside RealtimeProvider");
  }
  return ctx;
}
