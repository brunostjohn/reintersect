import type { MessageReactionSource } from "@/components/chat/model/surface";
import type { ChatAnchorRow } from "@/components/chat/model/types";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureMobileEvent } from "@/lib/analytics";
import { observeMutation } from "@/lib/optimisticMutation";

interface AnchorReactInput {
  readonly anchor: ChatAnchorRow;
  readonly emoji: string;
  readonly source: MessageReactionSource;
}

type AnchorUnreactInput = Omit<AnchorReactInput, "source">;

export const useAnchorReactions = (teamId: string) => {
  const zero = useZero();

  const react = ({ anchor, emoji, source }: AnchorReactInput) => {
    const postId = anchor.conversation.conversationId;

    captureMobileEvent("post_reaction_selected", {
      action: "add",
      post_id: postId,
      target_circle_id: teamId,
      emoji,
      source,
    });
    observeMutation(() =>
      zero.mutate(
        mutators.postReaction.create({ emoji, postId, id: createId(), createdAt: Date.now() }),
      ),
    );
  };

  const unreact = ({ anchor, emoji }: AnchorUnreactInput) => {
    const postId = anchor.conversation.conversationId;

    captureMobileEvent("post_reaction_selected", {
      action: "remove",
      post_id: postId,
      target_circle_id: teamId,
      emoji,
      source: "reaction_chip",
    });
    observeMutation(() => zero.mutate(mutators.postReaction.delete({ emoji, postId })));
  };

  return { react, unreact };
};
