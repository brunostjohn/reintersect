import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import { m } from "@reintersect/copy/messages";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { AgentErrorCard } from "@/components/agents/AgentErrorCard";

interface AgentFailedReplyProps {
  lastEvent: AgentEvent | undefined;
  turn: AgentTurnContext;
  onReload: () => void;
}

const retryLastTurn = ({ lastEvent, turn, onReload }: AgentFailedReplyProps) => {
  const { assistantMessage, userMessage } = lastEvent ?? {};
  const capabilities = AGENT_CAPABILITIES[turn.conversationType];
  if (assistantMessage && turn.canWrite)
    return capabilities.regenerate
      ? turn.onRegenerate(assistantMessage.id)
      : turn.onContinue(assistantMessage.id);
  if (
    lastEvent &&
    userMessage &&
    turn.canWrite &&
    capabilities.edit &&
    userMessage.author?.id === turn.myMemberId
  )
    return turn.onSaveEditedMessage({
      userMessageId: userMessage.id,
      eventId: lastEvent.id,
      content: userMessage.content as JSONContent,
    });
  onReload();
  return Promise.resolve();
};

export const AgentFailedReply = (props: AgentFailedReplyProps) => {
  const data: AgentErrorData = {
    kind: "internal",
    phase: "failed",
    provider: null,
    title: m.agents_status_last_reply_failed(),
    retryable: true,
  };

  return <AgentErrorCard data={data} onRetry={() => retryLastTurn(props)} />;
};
