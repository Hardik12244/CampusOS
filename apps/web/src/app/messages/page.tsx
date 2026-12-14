import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessagesWorkspaceClient } from "@/components/messages/MessagesWorkspaceClient";
import {
  getServerAuth,
  getServerInitialConversations,
  getServerInitialMessages,
} from "@/lib/server-auth";

export const metadata: Metadata = {
  title: "Messages",
};

interface MessagesPageProps {
  searchParams: Promise<{ conversationId?: string }>;
}

export default async function MessagesPage({ searchParams }: MessagesPageProps) {
  const resolvedParams = await searchParams;
  const initialConversationId = resolvedParams.conversationId?.trim() || null;

  const [auth, initialConversations, initialMessagesData] = await Promise.all([
    getServerAuth(),
    getServerInitialConversations(),
    initialConversationId ? getServerInitialMessages(initialConversationId) : Promise.resolve(null),
  ]);
  if (!auth) {
    redirect("/login?next=/messages");
  }

  return (
    <MessagesWorkspaceClient
      currentUserId={auth.user.id}
      initialConversationId={initialConversationId}
      initialConversations={initialConversations}
      initialMessagesData={initialMessagesData}
    />
  );
}
