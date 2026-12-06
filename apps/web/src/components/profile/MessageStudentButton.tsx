"use client";

import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiRequest, type ConversationItem } from "@/lib/api";

export function MessageStudentButton({
  recipientUserId,
  recipientName,
}: {
  recipientUserId: string;
  recipientName: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleStartChat() {
    setLoading(true);
    try {
      const res = await apiRequest<{ conversation: ConversationItem }>(
        "/api/messages/conversations/direct",
        {
          method: "POST",
          body: { recipientUserId },
        },
      );
      router.push(`/messages?conversationId=${encodeURIComponent(res.conversation.id)}`);
    } catch (error) {
      showToast({
        tone: "error",
        title: `Could not message ${recipientName}`,
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="primary"
      size="md"
      loading={loading}
      onClick={() => void handleStartChat()}
    >
      <MessageSquare className="h-4 w-4" />
      Message
    </Button>
  );
}
