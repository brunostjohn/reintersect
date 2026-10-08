import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";

const trackedSharedOpens = new Set<string>();

interface AgentConversationReadOptions {
  conversationId: string;
  lastRespondedAt: number | null | undefined;
  ready: boolean;
  shareKind: "member" | "circle" | undefined;
  isOwner: boolean;
}

export const useAgentConversationRead = ({
  conversationId,
  lastRespondedAt,
  ready,
  shareKind,
  isOwner,
}: AgentConversationReadOptions) => {
  const zero = useZero();
  const reported = useRef<string | null>(null);
  const [active, setActive] = useState(AppState.currentState === "active");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      reported.current = null;
      setFocused(true);
      return () => {
        setFocused(false);
      };
    }, []),
  );

  useEffect(() => {
    if (!(focused && active && ready && lastRespondedAt && conversationId)) return;
    const mark = `${conversationId}:${lastRespondedAt}`;
    if (reported.current === mark) return;

    const markRead = () => {
      if (reported.current === mark) return;
      reported.current = mark;
      runMutation(
        zero.mutate(
          mutators.ai.markConversationRead({
            conversationId,
            readStateId: createId(),
            lastReadAt: Date.now(),
          }),
        ),
        { silent: true },
      );
      if (shareKind && !trackedSharedOpens.has(conversationId)) {
        trackedSharedOpens.add(conversationId);
        captureMobileEvent("agent_shared_conversation_opened", {
          conversation_id: conversationId,
          share_kind: shareKind,
          is_owner: isOwner,
        });
      }
    };
    const timeout = setTimeout(markRead, 1000);
    return () => {
      clearTimeout(timeout);
      markRead();
    };
  }, [focused, active, conversationId, lastRespondedAt, ready, shareKind, isOwner, zero]);
};
