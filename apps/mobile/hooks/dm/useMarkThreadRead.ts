import type { ChatMessage, Conversation } from "@/components/dms/dmContext";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useFocusEffect } from "expo-router";
import { useEffect, useRef } from "react";
import { runMutation } from "@/lib/runMutation";

const MARK_READ_DEBOUNCE_MS = 300;

interface UseMarkThreadReadOptions {
  partnerId: string | undefined;
  conversation: Conversation | undefined;
  messages: ChatMessage[];
}

export const useMarkThreadRead = ({
  partnerId,
  conversation,
  messages,
}: UseMarkThreadReadOptions) => {
  const z = useZero();
  const conversationRef = useRef(conversation);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    conversationRef.current = conversation;
  });

  const markRead = () => {
    if (typeof partnerId !== "string") return;
    if ((conversationRef.current?.unreadCount ?? 0) === 0) return;

    runMutation(z.mutate(mutators.message.readMessages({ fromMemberId: partnerId })), {
      silent: true,
    });
  };

  useFocusEffect(() => {
    isFocusedRef.current = true;
    markRead();

    return () => {
      isFocusedRef.current = false;
    };
  });

  const newestMessageId = messages.at(-1)?.id;
  const unreadCount = conversation?.unreadCount ?? 0;
  useEffect(() => {
    if (unreadCount === 0 || newestMessageId === undefined) return;
    if (typeof partnerId !== "string") return;

    const timeout = setTimeout(() => {
      if (!isFocusedRef.current) return;
      if ((conversationRef.current?.unreadCount ?? 0) === 0) return;
      runMutation(z.mutate(mutators.message.readMessages({ fromMemberId: partnerId })), {
        silent: true,
      });
    }, MARK_READ_DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [unreadCount, newestMessageId, partnerId, z]);
};
