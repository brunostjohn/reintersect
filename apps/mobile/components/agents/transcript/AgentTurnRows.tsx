import type { AgentTurnContext } from "@/components/agents/types";
import type { TurnSegment } from "@/lib/agents/types";
import type { TurnView } from "./turnView";
import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { Option } from "effect";
import { View } from "react-native";
import { AgentChainSegment } from "@/components/agents/AgentChainSegment";
import { AgentDataSegment } from "@/components/agents/AgentDataSegment";
import { AgentFeedback } from "@/components/agents/AgentFeedback";
import { AgentForkAction } from "@/components/agents/AgentForkAction";
import { AgentMainAgentMessage } from "@/components/agents/AgentMainAgentMessage";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { AgentMessageActions } from "@/components/agents/AgentMessageActions";
import { AgentMessageAttachments } from "@/components/agents/AgentMessageAttachments";
import { AgentMessageReactions } from "@/components/agents/AgentMessageReactions";
import { AgentTurnWaiting } from "@/components/agents/AgentTurnWaiting";
import { decodeChainRecord } from "@/components/agents/chain/chainFacts";
import { useAgentMessageReaction } from "@/hooks/agents/useAgentMessageReaction";
import { isHarnessConversation } from "@/lib/agents/harnessItems";
import { segmentText, turnCopyText, turnFailure } from "@/lib/agents/turnState";

interface AgentTurnSegmentProps {
  view: TurnView;
  segment: TurnSegment;
  turn: AgentTurnContext;
}

export const AgentTurnSegment = ({ view, segment, turn }: AgentTurnSegmentProps) => {
  if (segment.kind === "chain")
    return (
      <AgentChainSegment
        key={segment.key}
        conversationId={turn.conversationId}
        segment={segment}
        streaming={view.streaming}
        harness={isHarnessConversation(turn.conversationType)}
        live={view.working}
        record={Option.getOrUndefined(decodeChainRecord(view.chain.summaries.get(segment.id)))}
        turnStartedAt={view.chain.startedAt}
        first={segment.key === view.chain.firstKey}
      />
    );
  if (segment.kind === "text") {
    const text = segmentText(segment);

    if (isMainAgentMessagePart(segment.part)) return <AgentMainAgentMessage text={text} />;
    return text.trim() ? (
      <AgentMarkdown
        content={text}
        tone="reading"
        streaming={view.streaming}
        arrivalScope={segment.key}
      />
    ) : null;
  }
  return (
    <AgentDataSegment
      conversationId={turn.conversationId}
      messageId={view.messageId}
      segment={segment}
      held={view.working}
      onRegenerate={view.onRegenerate}
      onContinue={view.onContinue}
    />
  );
};

interface AgentTurnEndProps {
  view: TurnView;
  turn: AgentTurnContext;
}

export const AgentTurnEnd = ({ view, turn }: AgentTurnEndProps) => {
  const { messageId, message, working, segments } = view;
  const reaction = useAgentMessageReaction({ conversationId: turn.conversationId, messageId });
  const failed = Option.isSome(turnFailure(segments));

  return (
    <>
      {view.attachments.length > 0 ? (
        <View className="pt-2">
          <AgentMessageAttachments attachments={view.attachments} />
        </View>
      ) : null}
      {working && !turn.readOnly ? (
        <AgentTurnWaiting live={view.live} working={working} onStop={turn.onStop} />
      ) : null}
      {message && !working && !turn.readOnly ? (
        <View className="gap-2 pt-2">
          <AgentMessageReactions
            conversationId={turn.conversationId}
            messageId={messageId}
            reactions={message.reactions}
            enabled={turn.reactionsEnabled}
          />
          <AgentMessageActions
            copyText={turnCopyText(segments)}
            fork={<AgentForkAction turn={turn} message={message} />}
            feedback={
              <AgentFeedback
                conversationId={turn.conversationId}
                assistantMessageId={messageId}
                feedback={message.feedback[0]}
              />
            }
            onAddReaction={
              turn.reactionsEnabled && message.reactions.length === 0 ? reaction.pick : undefined
            }
            onRegenerate={failed ? undefined : view.onRegenerate}
          />
        </View>
      ) : null}
    </>
  );
};
