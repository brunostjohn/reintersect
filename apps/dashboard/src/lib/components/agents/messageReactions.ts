import type { ReactionSource } from "$lib/analytics/types";
import type { useZero } from "$lib/components/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";

type ZeroClient = ReturnType<typeof useZero>;

interface AddAgentMessageReactionOptions {
  z: ZeroClient;
  conversationId: string;
  messageId: string;
  emoji: string;
  source: ReactionSource;
}

export const addAgentMessageReaction = ({
  z,
  conversationId,
  messageId,
  emoji,
  source,
}: AddAgentMessageReactionOptions) => {
  analytics.capture("agent_message_reaction_selected", {
    action: "add",
    conversation_id: conversationId,
    emoji,
    message_id: messageId,
    source,
  });
  z.mutate(
    mutators.ai.addMessageReaction({
      conversationId,
      messageId,
      emoji,
      id: createId(),
      createdAt: Date.now(),
    }),
  );
};

interface RemoveAgentMessageReactionOptions {
  z: ZeroClient;
  conversationId: string;
  messageId: string;
  emoji: string;
}

export const removeAgentMessageReaction = ({
  z,
  conversationId,
  messageId,
  emoji,
}: RemoveAgentMessageReactionOptions) => {
  analytics.capture("agent_message_reaction_selected", {
    action: "remove",
    conversation_id: conversationId,
    emoji,
    message_id: messageId,
    source: "reaction_chip",
  });
  z.mutate(mutators.ai.removeMessageReaction({ conversationId, messageId, emoji }));
};
