import type { ChatMessage, Conversation } from "@/components/dms/dmContext";
import { useState } from "react";

interface UseFirstUnreadMessageIdOptions {
  messages: ChatMessage[];
  partnerId: string | undefined;
  conversation: Conversation | undefined;
  complete: boolean;
}

export const useFirstUnreadMessageId = ({
  messages,
  partnerId,
  conversation,
  complete,
}: UseFirstUnreadMessageIdOptions) => {
  const [firstNonzeroUnreadCount, setFirstNonzeroUnreadCount] = useState<number | null>(null);
  const unreadCount = conversation?.unreadCount ?? 0;
  if (firstNonzeroUnreadCount === null && unreadCount > 0) setFirstNonzeroUnreadCount(unreadCount);

  const [resolution, setResolution] = useState<string | null | undefined>(undefined);

  if (resolution === undefined && firstNonzeroUnreadCount !== null && messages.length > 0) {
    const rawIndex = messages.length - firstNonzeroUnreadCount;
    const candidate = messages[Math.max(0, rawIndex)];
    const ready = (rawIndex >= 0 || complete) && candidate !== undefined;
    if (ready) {
      const suppressed = rawIndex >= 0 && candidate.fromMemberId !== partnerId;
      setResolution(suppressed ? null : candidate.id);
    }
  }

  return resolution ?? null;
};
