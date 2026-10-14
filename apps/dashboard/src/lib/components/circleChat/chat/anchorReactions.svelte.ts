import type { MessageReactionSource } from "$lib/components/chatSurface/types";
import type { ChatAnchorRow } from "$lib/components/circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { useZeroMutation } from "$lib/components/zero";
import { useChatInteraction } from "./chatInteraction.svelte";

export const useAnchorReactions = (anchor: () => ChatAnchorRow) => {
  const interaction = useChatInteraction();
  const create = useZeroMutation(() => ({ mutator: mutators.postReaction.create }));
  const remove = useZeroMutation(() => ({ mutator: mutators.postReaction.delete }));

  const react = (emoji: string, source: MessageReactionSource) => {
    const postId = anchor().conversation.conversationId;

    analytics.capture("post_reaction_selected", {
      action: "add",
      post_id: postId,
      target_circle_id: interaction.teamId,
      emoji,
      source,
    });
    void create.mutate({ emoji, postId, id: createId(), createdAt: Date.now() });
  };

  const unreact = (emoji: string) => {
    const postId = anchor().conversation.conversationId;

    analytics.capture("post_reaction_selected", {
      action: "remove",
      post_id: postId,
      target_circle_id: interaction.teamId,
      emoji,
      source: "reaction_chip",
    });
    void remove.mutate({ emoji, postId });
  };

  return { react, unreact };
};
