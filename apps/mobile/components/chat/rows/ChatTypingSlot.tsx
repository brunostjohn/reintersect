import type { TypingScope } from "@reintersect/effect/schema";
import { TYPING_TTL } from "@reintersect/effect/schema";
import { Duration } from "effect";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTypingWatch } from "@/hooks/useRealtimeActivity";
import { ChatTypers } from "./ChatTypers";
import { AGENT_NOT_TYPING, agentReplied, isAgentTyping, visibleTypers } from "./typingAgent";

export const CHAT_TYPING_SLOT_PX = 40;

const SLOT_FRAME = { height: CHAT_TYPING_SLOT_PX };
const AGENT_RESHOW_MS = Duration.toMillis(TYPING_TTL);

export interface ChatTypingSlotProps {
  scope: TypingScope;
  latestAgentMessageId?: string | null;
  shown?: boolean;
}

export const ChatTypingSlot = ({
  scope,
  latestAgentMessageId = null,
  shown = true,
}: ChatTypingSlotProps) => {
  const typers = useTypingWatch(scope);
  const agentTyping = shown && isAgentTyping(typers);
  const [mark, setMark] = useState(AGENT_NOT_TYPING);

  if (mark.typing !== agentTyping) {
    setMark(agentTyping ? { typing: true, messageId: latestAgentMessageId } : AGENT_NOT_TYPING);
  }

  const replied = agentReplied({ mark, latestAgentMessageId });

  useEffect(() => {
    if (!replied) return;

    const reshow = setTimeout(
      () => setMark({ typing: true, messageId: latestAgentMessageId }),
      AGENT_RESHOW_MS,
    );

    return () => clearTimeout(reshow);
  }, [replied, latestAgentMessageId]);

  return (
    <View
      pointerEvents="none"
      className="flex-row items-end overflow-hidden px-4 pb-0.5"
      style={SLOT_FRAME}
      testID="chatTypingSlot"
    >
      {shown ? <ChatTypers typers={visibleTypers({ typers, replied })} /> : null}
    </View>
  );
};
