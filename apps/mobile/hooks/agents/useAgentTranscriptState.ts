import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { useAgentTranscriptWindow } from "@/components/agents/useAgentTranscriptWindow";
import type { LiveAnchor } from "@/lib/agents/liveParts";
import { useTranscriptUpgrade } from "@/hooks/agents/useTranscriptUpgrade";
import { lastTurnState } from "@/lib/agents/agentTurn";
import { buildAgentMessageView } from "@/lib/agents/messageProgress";

interface AgentTranscriptStateOptions {
  conversationId: string;
  transcriptWindow: ReturnType<typeof useAgentTranscriptWindow>;
  liveMessages: readonly AgentUIMessage[];
  anchorsFor: (messageId: string) => readonly LiveAnchor[];
}

export const useAgentTranscriptState = ({
  conversationId,
  transcriptWindow: { events, eventsDetails, targetEvent, targetPage },
  liveMessages,
  anchorsFor,
}: AgentTranscriptStateOptions) => {
  const view = buildAgentMessageView({ events, targetPage, targetEvent, liveMessages });
  const { chronologicalEvents } = view;

  useTranscriptUpgrade({
    conversationId,
    events: chronologicalEvents,
    settled: eventsDetails?.type === "complete",
  });

  return {
    ...view,
    lastTurn: lastTurnState({ events: chronologicalEvents, liveMessages, anchorsFor }),
    lastAssistantMessageId: chronologicalEvents.findLast((event) => !!event.assistantMessage)
      ?.assistantMessage?.id,
    lastUserEvent: chronologicalEvents.findLast((event) => !!event.userMessage),
    latestTurnCompacted: chronologicalEvents.at(-1)?.systemEvent?.kind === "compaction",
  };
};
