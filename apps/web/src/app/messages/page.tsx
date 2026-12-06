import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessagesWorkspaceClient } from "@/components/messages/MessagesWorkspaceClient";
import { getServerAuth } from "@/lib/server-auth";

export const metadata: Metadata = {
  title: "Messages",
};

interface MessagesPageProps {
  searchParams: Promise<{ conversationId?: string }>;
}

export default async function MessagesPage({ searchParams }: MessagesPageProps) {
  const auth = await getServerAuth();
  if (!auth) {
    redirect("/login?next=/messages");
  }

  const resolvedParams = await searchParams;
  const initialConversationId = resolvedParams.conversationId?.trim() || null;

  return (
    <MessagesWorkspaceClient
      currentUserId={auth.user.id}
      initialConversationId={initialConversationId}
    />
  );
}
