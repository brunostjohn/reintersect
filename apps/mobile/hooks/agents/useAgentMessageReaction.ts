import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";

type ReactionSource = "reaction_chip" | "reaction_picker";

interface AgentMessageReactionOptions {
  conversationId: string;
  messageId: string;
}

export const useAgentMessageReaction = ({
  conversationId,
  messageId,
}: AgentMessageReactionOptions) => {
  const zero = useZero();
  const { pickEmoji } = useEmojiPicker();

  const add = (emoji: string, source: ReactionSource) => {
    captureMobileEvent("agent_message_reaction_selected", {
      action: "add",
      conversation_id: conversationId,
      message_id: messageId,
      emoji,
      source,
    });
    runMutation(
      zero.mutate(
        mutators.ai.addMessageReaction({
          conversationId,
          messageId,
          emoji,
          id: createId(),
          createdAt: Date.now(),
        }),
      ),
    );
  };

  const remove = (emoji: string) => {
    captureMobileEvent("agent_message_reaction_selected", {
      action: "remove",
      conversation_id: conversationId,
      message_id: messageId,
      emoji,
      source: "reaction_chip",
    });
    runMutation(
      zero.mutate(mutators.ai.removeMessageReaction({ conversationId, messageId, emoji })),
    );
  };

  return {
    add,
    remove,
    pick: () => pickEmoji((emoji) => add(emoji, "reaction_picker"), { customEmoji: "reaction" }),
  };
};
