import { useZero } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { runMutation } from "@/lib/runMutation";

export const useAgentChatOpened = (conversationId: string) => {
  const zero = useZero();
  const focused = useIsFocused();

  useEffect(() => {
    if (!(focused && conversationId)) return;

    const readKey = NotificationKeys.agentConversation(conversationId);

    runMutation(zero.mutate(mutators.notifications.markReadByReadKey({ readKey })), {
      silent: true,
    });
  }, [focused, conversationId, zero]);
};
