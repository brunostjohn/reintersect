import type { JSONContent } from "@tiptap/core";
import type {
  AgentEvent,
  AgentTranscriptEventProps,
  AgentTurnContext,
} from "@/components/agents/types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { View } from "react-native";
import { AgentUserMessage } from "@/components/agents/AgentMessage";
import { AgentMessageReactions } from "@/components/agents/AgentMessageReactions";
import { useEditContentSheet } from "@/components/EditContentSheet";
import { useAgentMessageReaction } from "@/hooks/agents/useAgentMessageReaction";

type UserMessageRow = NonNullable<AgentEvent["userMessage"]>;

interface AgentTranscriptUserEventProps extends AgentTranscriptEventProps {
  userMessage: UserMessageRow;
}

const messageAuthor = (userMessage: UserMessageRow, turn: AgentTurnContext) => {
  const { author } = userMessage;
  if (!(author && (turn.showAuthors || author.id !== turn.myMemberId))) return undefined;
  return { memberId: author.id, name: userDisplayName(author.user, "") };
};

export const AgentTranscriptUserEvent = ({
  event,
  userMessage,
  turn,
  onLayout,
}: AgentTranscriptUserEventProps) => {
  const editSheet = useEditContentSheet();
  const reaction = useAgentMessageReaction({
    conversationId: turn.conversationId,
    messageId: userMessage.id,
  });
  const author = messageAuthor(userMessage, turn);
  const editable =
    AGENT_CAPABILITIES[turn.conversationType].edit &&
    turn.canWrite &&
    !turn.isGenerating &&
    !turn.latestTurnCompacted &&
    event.id === turn.lastUserEventId &&
    userMessage.author?.id === turn.myMemberId;
  const edit = () =>
    editSheet.present({
      content: userMessage.content as JSONContent,
      heading: m.common_actions_edit(),
      webPath: `/agents/${turn.conversationId}#message-${userMessage.id}`,
      onSave: async ({ content }) =>
        turn.onSaveEditedMessage({ userMessageId: userMessage.id, eventId: event.id, content }),
    });

  return (
    <View onLayout={onLayout}>
      <AgentUserMessage
        id={userMessage.id}
        content={userMessage.content}
        attachments={userMessage.attachments}
        author={author}
        onAddReaction={turn.reactionsEnabled ? reaction.pick : undefined}
        onEdit={editable ? edit : undefined}
      />
      <AgentMessageReactions
        conversationId={turn.conversationId}
        messageId={userMessage.id}
        reactions={userMessage.reactions}
        enabled={turn.reactionsEnabled}
        align="end"
        className={author ? "mr-8" : undefined}
      />
    </View>
  );
};
