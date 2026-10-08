import type { LayoutChangeEvent } from "react-native";
import type { AgentTurnContext } from "@/components/agents/types";
import type { TurnEntry } from "@/lib/agents/transcriptEntries";
import type { AgentEvent, TurnSegment } from "@/lib/agents/types";
import { isMainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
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
import { useAgentMessageReaction } from "@/hooks/agents/useAgentMessageReaction";
import { turnMessageOf, turnSegmentsOf } from "@/lib/agents/agentTurn";
import { isHarnessConversation } from "@/lib/agents/harnessItems";
import { segmentText, turnCopyText, turnFailure, turnHasContent } from "@/lib/agents/turnState";

interface AgentTurnProps {
  entry: TurnEntry<AgentEvent>;
  turn: AgentTurnContext;
  onLayout?: (event: LayoutChangeEvent) => void;
}

interface TurnSegmentRowProps {
  messageId: string;
  segment: TurnSegment;
  turn: AgentTurnContext;
  streaming: boolean;
  held: boolean;
  onRegenerate?: () => Promise<void>;
  onContinue?: () => Promise<void>;
}

const TurnSegmentRow = ({ messageId, segment, turn, streaming, ...data }: TurnSegmentRowProps) => {
  if (segment.kind === "chain")
    return (
      <AgentChainSegment
        conversationId={turn.conversationId}
        segment={segment}
        streaming={streaming}
        harness={isHarnessConversation(turn.conversationType)}
        live={data.held}
      />
    );
  if (segment.kind === "text") {
    const text = segmentText(segment);

    if (isMainAgentMessagePart(segment.part)) return <AgentMainAgentMessage text={text} />;
    return text.trim() ? (
      <AgentMarkdown content={text} tone="reading" streaming={streaming} />
    ) : null;
  }
  return (
    <AgentDataSegment
      conversationId={turn.conversationId}
      messageId={messageId}
      segment={segment}
      {...data}
    />
  );
};

const canActOn = (turn: AgentTurnContext, messageId: string) =>
  turn.canWrite &&
  !turn.isGenerating &&
  !turn.latestTurnCompacted &&
  !turn.pendingClientTool &&
  messageId === turn.lastAssistantMessageId;

export const AgentTurn = ({ entry, turn, onLayout }: AgentTurnProps) => {
  const { messageId } = entry;
  const message = turnMessageOf(entry);
  const live = turn.liveById.get(messageId);
  const reaction = useAgentMessageReaction({ conversationId: turn.conversationId, messageId });
  const segments = turnSegmentsOf({ entry, live, anchors: turn.anchorsFor(messageId) });
  const attachments = message?.attachments ?? [];

  if (!turnHasContent(segments, attachments.length)) return null;

  const latest = message === undefined || messageId === turn.lastAssistantMessageId;
  const working = turn.isGenerating && latest;
  const canAct = canActOn(turn, messageId);
  const onRegenerate =
    canAct && !turn.retryPending && AGENT_CAPABILITIES[turn.conversationType].regenerate
      ? () => turn.onRegenerate(messageId)
      : undefined;
  const failed = Option.isSome(turnFailure(segments));

  return (
    <View testID={`agentMessage-${messageId}`} onLayout={onLayout} className="gap-2">
      {segments.map((segment) => (
        <TurnSegmentRow
          key={segment.key}
          messageId={messageId}
          segment={segment}
          turn={turn}
          streaming={turn.streaming && live !== undefined}
          held={working}
          onRegenerate={onRegenerate}
          onContinue={canAct ? () => turn.onContinue(messageId) : undefined}
        />
      ))}
      <AgentMessageAttachments attachments={attachments} />
      {working && !turn.readOnly ? (
        <AgentTurnWaiting live={live} working={working} onStop={turn.onStop} />
      ) : null}
      {message && !working && !turn.readOnly ? (
        <>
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
            onRegenerate={failed ? undefined : onRegenerate}
          />
        </>
      ) : null}
    </View>
  );
};
