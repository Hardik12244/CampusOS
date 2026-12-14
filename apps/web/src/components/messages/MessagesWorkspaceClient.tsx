"use client";

import {
  ArrowLeft,
  BriefcaseBusiness,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRealtime } from "@/components/RealtimeProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import {
  ApiClientError,
  apiRequest,
  getMessageAttachmentUrl,
  type ConversationItem,
  type ConversationType,
  type ConversationsListResponse,
  type MessageAttachmentItem,
  type MessageItem,
  type MessagesListResponse,
} from "@/lib/api";
import { formatFileSize, formatInrFromPaise, formatRelativeTime } from "@/lib/assignments";

type FilterTab = "ALL" | ConversationType;

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: "ALL", label: "All" },
  { key: "DIRECT", label: "Direct" },
  { key: "JOB", label: "Jobs" },
  { key: "PRODUCT", label: "Buy & Sell" },
];

const ACCEPTED_CHAT_FILES = ".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp";
const MAX_CHAT_ATTACHMENTS = 5;

function getConversationBadge(type: ConversationType): {
  label: string;
  tone: "lime" | "lavender" | "sky" | "neutral";
} {
  switch (type) {
    case "JOB":
      return { label: "Job", tone: "lavender" };
    case "PRODUCT":
      return { label: "Buy & Sell", tone: "sky" };
    case "DIRECT":
    default:
      return { label: "Direct", tone: "neutral" };
  }
}

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function sortConversations(items: ConversationItem[]): ConversationItem[] {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.lastMessageAt ?? a.updatedAt).getTime();
    const bTime = new Date(b.lastMessageAt ?? b.updatedAt).getTime();
    return bTime - aTime;
  });
}

export function MessagesWorkspaceClient({
  currentUserId,
  initialConversationId,
  initialConversations,
  initialMessagesData,
}: {
  currentUserId: string;
  initialConversationId: string | null;
  initialConversations?: ConversationsListResponse | null;
  initialMessagesData?: MessagesListResponse | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const {
    isConnected,
    joinConversation,
    leaveConversation,
    focusConversation,
    refreshUnreadCounts,
    subscribe,
  } = useRealtime();

  const [filterTab, setFilterTab] = useState<FilterTab>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [conversations, setConversations] = useState<ConversationItem[]>(
    initialConversations ? sortConversations(initialConversations.conversations) : [],
  );
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(
    initialConversations ? "ALL:" : null,
  );
  const currentQueryKey = `${filterTab}:${debouncedSearch}`;
  const loadingConversations = loadedQueryKey !== currentQueryKey;

  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(
    initialConversationId,
  );
  const [activeConversation, setActiveConversation] = useState<ConversationItem | null>(
    initialMessagesData?.conversation ?? null,
  );
  const [messages, setMessages] = useState<MessageItem[]>(initialMessagesData?.messages ?? []);
  const [loadedThreadId, setLoadedThreadId] = useState<string | null>(
    initialConversationId && initialMessagesData ? initialConversationId : null,
  );
  const loadingMessages = Boolean(
    selectedConversationId && loadedThreadId !== selectedConversationId,
  );
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(
    initialMessagesData?.pagination.hasMore ?? false,
  );
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialMessagesData?.pagination.nextCursor ?? null,
  );
  const skipInitialConversationsRef = useRef(Boolean(initialConversations));
  const skipInitialMessagesRef = useRef(Boolean(initialConversationId && initialMessagesData));

  const [messageText, setMessageText] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [previewImage, setPreviewImage] = useState<MessageAttachmentItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(selectedConversationId);

  useEffect(() => {
    selectedIdRef.current = selectedConversationId;
  }, [selectedConversationId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    bottomAnchorRef.current?.scrollIntoView({ behavior, block: "end" });
  }, []);

  useEffect(() => {
    if (skipInitialConversationsRef.current && currentQueryKey === "ALL:") {
      skipInitialConversationsRef.current = false;
      return;
    }
    skipInitialConversationsRef.current = false;
    let cancelled = false;
    const params = new URLSearchParams();
    params.set("type", filterTab);
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    params.set("limit", "40");

    void apiRequest<ConversationsListResponse>(`/api/messages/conversations?${params.toString()}`)
      .then((data) => {
        if (cancelled) {
          return;
        }
        setConversations(sortConversations(data.conversations));
        setLoadedQueryKey(currentQueryKey);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setLoadedQueryKey(currentQueryKey);
        showToast({
          tone: "error",
          title: "Could not load conversations",
          description:
            error instanceof ApiClientError ? error.message : "Please refresh to try again.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [filterTab, debouncedSearch, currentQueryKey, showToast]);

  const markRead = useCallback(
    async (conversationId: string) => {
      try {
        const res = await apiRequest<{
          conversation: ConversationItem;
          totalUnreadCount: number;
        }>(`/api/messages/conversations/${conversationId}/read`, {
          method: "POST",
        });
        setConversations((prev) =>
          prev.map((c) => (c.id === conversationId ? res.conversation : c)),
        );
        if (selectedIdRef.current === conversationId) {
          setActiveConversation(res.conversation);
        }
        void refreshUnreadCounts();
      } catch {
        // Ignore silent mark-read failures
      }
    },
    [refreshUnreadCounts],
  );

  useEffect(() => {
    if (!selectedConversationId) {
      focusConversation(null);
      return;
    }

    let cancelled = false;
    joinConversation(selectedConversationId);
    focusConversation(selectedConversationId);

    if (
      skipInitialMessagesRef.current &&
      selectedConversationId === initialConversationId &&
      initialMessagesData
    ) {
      skipInitialMessagesRef.current = false;
      requestAnimationFrame(() => scrollToBottom("auto"));
      const markReadTimer =
        initialMessagesData.conversation.unreadCount > 0
          ? setTimeout(() => {
              void markRead(selectedConversationId);
            }, 0)
          : null;
      return () => {
        if (markReadTimer) clearTimeout(markReadTimer);
        leaveConversation(selectedConversationId);
        focusConversation(null);
      };
    }
    skipInitialMessagesRef.current = false;

    void apiRequest<MessagesListResponse>(
      `/api/messages/conversations/${selectedConversationId}/messages?limit=40`,
    )
      .then((data) => {
        if (cancelled || selectedIdRef.current !== selectedConversationId) {
          return;
        }
        setActiveConversation(data.conversation);
        setMessages(data.messages);
        setHasMoreMessages(data.pagination.hasMore);
        setNextCursor(data.pagination.nextCursor);
        setLoadedThreadId(selectedConversationId);
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === data.conversation.id);
          return exists
            ? sortConversations(
                prev.map((c) => (c.id === data.conversation.id ? data.conversation : c)),
              )
            : sortConversations([data.conversation, ...prev]);
        });

        requestAnimationFrame(() => scrollToBottom("auto"));

        if (data.conversation.unreadCount > 0) {
          void markRead(selectedConversationId);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setLoadedThreadId(selectedConversationId);
        showToast({
          tone: "error",
          title: "Could not open conversation",
          description:
            error instanceof ApiClientError ? error.message : "Conversation may be unavailable.",
        });
        setSelectedConversationId(null);
        setActiveConversation(null);
      });

    return () => {
      cancelled = true;
      leaveConversation(selectedConversationId);
      focusConversation(null);
    };
  }, [
    selectedConversationId,
    initialConversationId,
    initialMessagesData,
    joinConversation,
    leaveConversation,
    focusConversation,
    markRead,
    scrollToBottom,
    showToast,
  ]);

  useEffect(() => {
    const unsubMessage = subscribe("message:new", ({ conversationId, message }) => {
      if (selectedIdRef.current !== conversationId) {
        return;
      }

      setMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) {
          return prev;
        }
        return [...prev, message];
      });

      requestAnimationFrame(() => scrollToBottom("smooth"));

      if (message.senderId && message.senderId !== currentUserId) {
        void markRead(conversationId);
      }
    });

    const unsubConv = subscribe("conversation:updated", ({ conversation }) => {
      setConversations((prev) => {
        const matchesTab = filterTab === "ALL" || conversation.type === filterTab;
        const without = prev.filter((item) => item.id !== conversation.id);
        if (!matchesTab && !prev.some((item) => item.id === conversation.id)) {
          return prev;
        }
        return sortConversations([conversation, ...without]);
      });

      if (selectedIdRef.current === conversation.id) {
        setActiveConversation((prev) =>
          prev
            ? {
                ...conversation,
                otherParticipant: conversation.otherParticipant ?? prev.otherParticipant,
              }
            : conversation,
        );
      }
    });

    const unsubRead = subscribe(
      "conversation:read",
      ({ conversationId, userId, lastReadMessageId, lastReadAt }) => {
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) {
              return conv;
            }
            if (userId === currentUserId) {
              return {
                ...conv,
                unreadCount: 0,
                myLastReadMessageId: lastReadMessageId,
                myLastReadAt: lastReadAt,
              };
            }
            return conv.otherParticipant
              ? {
                  ...conv,
                  otherParticipant: {
                    ...conv.otherParticipant,
                    lastReadMessageId,
                    lastReadAt,
                  },
                }
              : conv;
          }),
        );

        if (selectedIdRef.current === conversationId) {
          setActiveConversation((prev) => {
            if (!prev) {
              return prev;
            }
            if (userId === currentUserId) {
              return {
                ...prev,
                unreadCount: 0,
                myLastReadMessageId: lastReadMessageId,
                myLastReadAt: lastReadAt,
              };
            }
            return prev.otherParticipant
              ? {
                  ...prev,
                  otherParticipant: {
                    ...prev.otherParticipant,
                    lastReadMessageId,
                    lastReadAt,
                  },
                }
              : prev;
          });
        }
      },
    );

    return () => {
      unsubMessage();
      unsubConv();
      unsubRead();
    };
  }, [subscribe, currentUserId, filterTab, markRead, scrollToBottom]);

  function handleSelectConversation(convId: string) {
    if (convId !== selectedConversationId) {
      setActiveConversation(null);
      setMessages([]);
      setHasMoreMessages(false);
      setNextCursor(null);
    }
    setSelectedConversationId(convId);
    router.replace(`/messages?conversationId=${encodeURIComponent(convId)}`, { scroll: false });
  }

  function handleBackToList() {
    setSelectedConversationId(null);
    setActiveConversation(null);
    setMessages([]);
    router.replace("/messages", { scroll: false });
  }

  async function handleLoadOlderMessages() {
    if (!selectedConversationId || !nextCursor || loadingOlder) {
      return;
    }
    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    try {
      const data = await apiRequest<MessagesListResponse>(
        `/api/messages/conversations/${selectedConversationId}/messages?cursor=${encodeURIComponent(nextCursor)}&limit=40`,
      );
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const older = data.messages.filter((m) => !existingIds.has(m.id));
        return [...older, ...prev];
      });
      setHasMoreMessages(data.pagination.hasMore);
      setNextCursor(data.pagination.nextCursor);

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch {
      showToast({
        tone: "error",
        title: "Could not load older messages",
      });
    } finally {
      setLoadingOlder(false);
    }
  }

  function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (chosen.length === 0) {
      return;
    }

    const combined = [...pendingFiles, ...chosen].slice(0, MAX_CHAT_ATTACHMENTS);
    if (pendingFiles.length + chosen.length > MAX_CHAT_ATTACHMENTS) {
      showToast({
        tone: "info",
        title: `Up to ${MAX_CHAT_ATTACHMENTS} files per message`,
        description: "Extra files beyond the limit were skipped.",
      });
    }
    setPendingFiles(combined);
  }

  function removePendingFile(index: number) {
    setPendingFiles((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function submitCurrentMessage() {
    if (!selectedConversationId || sending) {
      return;
    }

    const trimmed = messageText.trim();
    if (!trimmed && pendingFiles.length === 0) {
      return;
    }

    setSending(true);
    try {
      let response: { message: MessageItem; conversation: ConversationItem };

      if (pendingFiles.length > 0) {
        const formData = new FormData();
        if (trimmed) {
          formData.append("body", trimmed);
        }
        for (const file of pendingFiles) {
          formData.append("attachments", file);
        }
        response = await apiRequest<{ message: MessageItem; conversation: ConversationItem }>(
          `/api/messages/conversations/${selectedConversationId}/messages`,
          {
            method: "POST",
            formData,
          },
        );
      } else {
        response = await apiRequest<{ message: MessageItem; conversation: ConversationItem }>(
          `/api/messages/conversations/${selectedConversationId}/messages`,
          {
            method: "POST",
            body: { body: trimmed },
          },
        );
      }

      setMessageText("");
      setPendingFiles([]);

      setMessages((prev) => {
        if (prev.some((m) => m.id === response.message.id)) {
          return prev;
        }
        return [...prev, response.message];
      });
      setActiveConversation(response.conversation);
      setConversations((prev) =>
        sortConversations([
          response.conversation,
          ...prev.filter((c) => c.id !== response.conversation.id),
        ]),
      );
      requestAnimationFrame(() => scrollToBottom("smooth"));
    } catch (error) {
      showToast({
        tone: "error",
        title: "Message failed to send",
        description: error instanceof ApiClientError ? error.message : "Please try sending again.",
      });
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void submitCurrentMessage();
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitCurrentMessage();
    }
  }

  const lastOutgoingMessageId = useMemo(() => {
    for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
      if (messages[idx]?.senderId === currentUserId) {
        return messages[idx]!.id;
      }
    }
    return null;
  }, [messages, currentUserId]);

  const isLastOutgoingSeen = useMemo(() => {
    if (!lastOutgoingMessageId || !activeConversation?.otherParticipant) {
      return false;
    }
    const { lastReadMessageId, lastReadAt } = activeConversation.otherParticipant;
    if (lastReadMessageId === lastOutgoingMessageId) {
      return true;
    }
    const lastOutgoingMsg = messages.find((m) => m.id === lastOutgoingMessageId);
    if (lastReadAt && lastOutgoingMsg) {
      return new Date(lastReadAt).getTime() >= new Date(lastOutgoingMsg.createdAt).getTime();
    }
    return false;
  }, [lastOutgoingMessageId, activeConversation, messages]);

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden rounded-3xl border border-[#E7E5E0] bg-white shadow-[0_8px_30px_rgba(23,23,23,0.05)]">
          {/* Left Pane — Inbox */}
          <aside
            className={`flex w-full shrink-0 flex-col border-r border-[#E7E5E0] bg-[#FAFAF8] md:w-84 lg:w-92 ${
              selectedConversationId ? "hidden md:flex" : "flex"
            }`}
          >
            <div className="border-b border-[#E7E5E0] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-[#171717]">Messages</h1>
                  <p className="text-xs text-[#78716C]">Direct chats, jobs & marketplace</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                    isConnected
                      ? "border-[#C8F36A] bg-[#FAFDF2] text-[#3F6212]"
                      : "border-[#E7E5E0] bg-[#FAFAF8] text-[#78716C]"
                  }`}
                >
                  {isConnected ? (
                    <>
                      <Wifi className="h-3 w-3" />
                      Live
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3" />
                      Offline
                    </>
                  )}
                </span>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78716C]" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search students or job chats..."
                  className="h-9 w-full rounded-full border border-[#E7E5E0] bg-[#FAFAF8] pl-9 pr-3 text-xs text-[#171717] placeholder:text-[#78716C] focus:border-[#171717] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-3 flex gap-1 overflow-x-auto pb-0.5">
                {FILTER_TABS.map((tab) => {
                  const active = filterTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilterTab(tab.key)}
                      className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "bg-[#171717] text-white"
                          : "border border-[#E7E5E0] bg-white text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#F0EFEA]">
              {loadingConversations ? (
                <div className="flex items-center justify-center py-16 text-xs text-[#78716C]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading inbox...
                </div>
              ) : conversations.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E7E5E0] bg-white">
                    {filterTab === "PRODUCT" ? (
                      <ShoppingBag className="h-5 w-5 text-[#57534E]" />
                    ) : (
                      <MessageSquare className="h-5 w-5 text-[#57534E]" />
                    )}
                  </div>
                  <p className="mt-3 text-sm font-semibold text-[#171717]">
                    {filterTab === "PRODUCT"
                      ? "Buy & Sell chats coming soon"
                      : "No conversations yet"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
                    {filterTab === "PRODUCT"
                      ? "Product conversations will appear here once Buy & Sell listings launch."
                      : "Message a student from their profile or open a chat from any active assignment job."}
                  </p>
                </div>
              ) : (
                conversations.map((conv) => {
                  const selected = conv.id === selectedConversationId;
                  const typeMeta = getConversationBadge(conv.type);
                  const other = conv.otherParticipant;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                        selected
                          ? "bg-[#FAFDF2] ring-1 ring-inset ring-[#C8F36A]"
                          : "bg-white hover:bg-[#FAFAF8]"
                      }`}
                    >
                      <Avatar
                        name={other?.fullName ?? conv.title}
                        imageUrl={other?.profileImageUrl}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-[#171717]">
                            {conv.type === "JOB" && other ? `${other.fullName}` : conv.title}
                          </p>
                          <span className="shrink-0 text-[11px] text-[#78716C]">
                            {conv.lastMessageAt ? formatRelativeTime(conv.lastMessageAt) : ""}
                          </span>
                        </div>

                        {conv.type !== "DIRECT" && (
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
                            <span className="truncate text-[11px] font-medium text-[#57534E]">
                              {conv.title}
                            </span>
                          </div>
                        )}

                        <div className="mt-1 flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-xs ${
                              conv.unreadCount > 0
                                ? "font-semibold text-[#171717]"
                                : "text-[#78716C]"
                            }`}
                          >
                            {conv.lastMessagePreview ?? "No messages yet — say hello!"}
                          </p>
                          {conv.unreadCount > 0 && (
                            <span className="inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#171717] px-1.5 py-0.5 text-[10px] font-semibold text-[#C8F36A]">
                              {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane — Active Thread */}
          <section
            className={`flex flex-1 flex-col bg-white ${
              selectedConversationId ? "flex" : "hidden md:flex"
            }`}
          >
            {!selectedConversationId ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-3xl border border-[#E7E5E0] bg-[#FAFAF8]">
                  <MessageSquare className="h-6 w-6 text-[#171717]" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-[#171717]">Select a conversation</h2>
                <p className="mt-1.5 max-w-sm text-sm text-[#57534E]">
                  Pick a thread from the left or start a direct chat from any student profile or job
                  workspace.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Link
                    href="/assignments"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F4F3EF]"
                  >
                    <BriefcaseBusiness className="h-3.5 w-3.5" />
                    Browse assignments
                  </Link>
                  <Link
                    href="/my-jobs"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#171717] px-4 text-xs font-medium text-white hover:bg-[#2a2a2a]"
                  >
                    My active jobs
                  </Link>
                </div>
              </div>
            ) : loadingMessages && !activeConversation ? (
              <div className="flex flex-1 items-center justify-center text-sm text-[#78716C]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Opening conversation...
              </div>
            ) : activeConversation ? (
              <>
                {/* Thread Header */}
                <header className="flex items-center justify-between gap-3 border-b border-[#E7E5E0] bg-white px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={handleBackToList}
                      aria-label="Back to conversations"
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E0] text-[#171717] hover:bg-[#F4F3EF] md:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>

                    <Avatar
                      name={
                        activeConversation.otherParticipant?.fullName ?? activeConversation.title
                      }
                      imageUrl={activeConversation.otherParticipant?.profileImageUrl}
                      size="md"
                    />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-semibold text-[#171717]">
                          {activeConversation.otherParticipant?.fullName ??
                            activeConversation.title}
                        </h2>
                        <Badge tone={getConversationBadge(activeConversation.type).tone}>
                          {getConversationBadge(activeConversation.type).label}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#57534E]">
                        {activeConversation.otherParticipant && (
                          <Link
                            href={`/profile/${activeConversation.otherParticipant.username}`}
                            className="truncate hover:text-[#171717] hover:underline"
                          >
                            @{activeConversation.otherParticipant.username}
                          </Link>
                        )}
                        {activeConversation.job && (
                          <>
                            <span>·</span>
                            <span className="truncate font-medium text-[#171717]">
                              {activeConversation.job.title}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {activeConversation.job && (
                      <Link
                        href={`/jobs/${activeConversation.job.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <BriefcaseBusiness className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Job Workspace</span>
                        <span className="text-[#78716C]">
                          · {formatInrFromPaise(activeConversation.job.agreedPricePaise)}
                        </span>
                        <ExternalLink className="h-3 w-3 text-[#78716C]" />
                      </Link>
                    )}
                    {activeConversation.otherParticipant && !activeConversation.job && (
                      <Link
                        href={`/profile/${activeConversation.otherParticipant.username}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] px-3 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        View profile
                      </Link>
                    )}
                  </div>
                </header>

                {/* Message Feed */}
                <div
                  ref={messagesContainerRef}
                  className="flex-1 space-y-3 overflow-y-auto bg-[#FAFAF8] px-4 py-4 sm:px-6"
                >
                  {hasMoreMessages && (
                    <div className="flex justify-center pb-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={loadingOlder}
                        onClick={() => void handleLoadOlderMessages()}
                      >
                        Load older messages
                      </Button>
                    </div>
                  )}

                  {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center">
                      <p className="text-sm font-medium text-[#171717]">Start the conversation</p>
                      <p className="mt-1 text-xs text-[#78716C]">
                        Keep all project details, drafts, and questions safely inside CampusOS.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      if (msg.type === "SYSTEM") {
                        return (
                          <div key={msg.id} className="flex justify-center py-1">
                            <div className="inline-flex max-w-md items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-center text-xs text-[#57534E] shadow-xs">
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
                              <span>{msg.body}</span>
                            </div>
                          </div>
                        );
                      }

                      const isMine = msg.senderId === currentUserId;
                      const showReadReceipt = isMine && msg.id === lastOutgoingMessageId;

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-3xl px-4 py-2.5 sm:max-w-[70%] ${
                              isMine
                                ? "rounded-br-lg bg-[#171717] text-white"
                                : "rounded-bl-lg border border-[#E7E5E0] bg-white text-[#171717]"
                            }`}
                          >
                            {msg.attachments.length > 0 && (
                              <div className={`space-y-2 ${msg.body ? "mb-2" : ""}`}>
                                {msg.attachments.map((att) =>
                                  att.isImage ? (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() => setPreviewImage(att)}
                                      className="block cursor-pointer overflow-hidden rounded-2xl border border-black/10 text-left"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={getMessageAttachmentUrl(att.id)}
                                        alt={att.originalName}
                                        className="max-h-60 w-auto rounded-2xl object-cover"
                                      />
                                    </button>
                                  ) : (
                                    <a
                                      key={att.id}
                                      href={getMessageAttachmentUrl(att.id)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-xs transition-colors ${
                                        isMine
                                          ? "border-white/15 bg-white/10 text-white hover:bg-white/15"
                                          : "border-[#E7E5E0] bg-[#FAFAF8] text-[#171717] hover:bg-[#F4F3EF]"
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <FileText className="h-4 w-4 shrink-0" />
                                        <span className="truncate font-medium">
                                          {att.originalName}
                                        </span>
                                      </span>
                                      <span className="flex shrink-0 items-center gap-1.5 opacity-80">
                                        <span>{formatFileSize(att.sizeBytes)}</span>
                                        <Download className="h-3.5 w-3.5" />
                                      </span>
                                    </a>
                                  ),
                                )}
                              </div>
                            )}

                            {msg.body && (
                              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                                {msg.body}
                              </p>
                            )}
                          </div>

                          <div className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-[#78716C]">
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {showReadReceipt && (
                              <span className="inline-flex items-center gap-0.5 font-medium">
                                {isLastOutgoingSeen ? (
                                  <>
                                    <CheckCheck className="h-3.5 w-3.5 text-[#3F6212]" />
                                    <span className="text-[#3F6212]">Seen</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Sent</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomAnchorRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleFormSubmit}
                  className="border-t border-[#E7E5E0] bg-white px-4 py-3 sm:px-5"
                >
                  {pendingFiles.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {pendingFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="inline-flex items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] py-1 pl-3 pr-2 text-xs text-[#171717]"
                        >
                          {file.type.startsWith("image/") ? (
                            <ImageIcon className="h-3.5 w-3.5 text-[#57534E]" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-[#57534E]" />
                          )}
                          <span className="max-w-[160px] truncate font-medium">{file.name}</span>
                          <span className="text-[#78716C]">{formatFileSize(file.size)}</span>
                          <button
                            type="button"
                            onClick={() => removePendingFile(idx)}
                            aria-label={`Remove ${file.name}`}
                            className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[#78716C] hover:bg-[#E7E5E0] hover:text-[#171717]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept={ACCEPTED_CHAT_FILES}
                      onChange={handleFilesSelected}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={sending || pendingFiles.length >= MAX_CHAT_ATTACHMENTS}
                      title="Attach image or document"
                      aria-label="Attach image or document"
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E0] bg-[#FAFAF8] text-[#171717] transition-colors hover:bg-[#F4F3EF] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>

                    <textarea
                      rows={1}
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder="Write a message... (Enter to send, Shift+Enter for new line)"
                      disabled={sending}
                      className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8] px-4 py-2.5 text-sm text-[#171717] placeholder:text-[#78716C] focus:border-[#171717] focus:bg-white focus:outline-none"
                    />

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={sending}
                      disabled={(!messageText.trim() && pendingFiles.length === 0) || sending}
                    >
                      <Send className="h-4 w-4" />
                      <span className="hidden sm:inline">Send</span>
                    </Button>
                  </div>
                </form>
              </>
            ) : null}
          </section>
        </div>
      </div>

      <Dialog
        open={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.originalName ?? "Image attachment"}
        description={
          previewImage
            ? `${previewImage.mimeType} · ${formatFileSize(previewImage.sizeBytes)}`
            : undefined
        }
      >
        {previewImage && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[#E7E5E0] bg-[#FAFAF8]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getMessageAttachmentUrl(previewImage.id)}
                alt={previewImage.originalName}
                className="mx-auto max-h-[65vh] w-auto object-contain"
              />
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={getMessageAttachmentUrl(previewImage.id)}
                download={previewImage.originalName}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#171717] px-4 text-sm font-medium text-white hover:bg-[#2a2a2a]"
              >
                <Download className="h-4 w-4" />
                Download file
              </a>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
