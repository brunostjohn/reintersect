import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { AnchorSurfaceReaction, TextReactionTarget } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { useZeroMutation } from "$lib/components/zero";

type ReactionAction = "add" | "remove";

interface CaptureOptions {
  target: TextReactionTarget;
  action: ReactionAction;
  emoji: string;
}

interface CreateOptions {
  target: TextReactionTarget;
  emoji: string;
  anchor: TextAnchor;
}

const captureCardReaction = ({ target, action, emoji }: CaptureOptions) => {
  if (target.kind === "post") {
    analytics.capture("post_reaction_selected", {
      action,
      emoji,
      post_id: target.id,
      target_circle_id: target.teamId,
      source: "text_card",
      snap: "none",
    });
    return;
  }

  analytics.capture("comment_reaction_selected", {
    action,
    emoji,
    comment_id: target.id,
    post_id: target.postId,
    target_circle_id: target.teamId,
    source: "text_card",
  });
};

const captureSelectionReaction = (
  target: TextReactionTarget,
  { emoji, source, snap }: AnchorSurfaceReaction,
) => {
  if (target.kind === "post") {
    analytics.capture("post_reaction_selected", {
      action: "add",
      emoji,
      post_id: target.id,
      target_circle_id: target.teamId,
      source,
      snap,
    });
    return;
  }

  analytics.capture("comment_reaction_selected", {
    action: "add",
    emoji,
    comment_id: target.id,
    post_id: target.postId,
    target_circle_id: target.teamId,
    source,
    snap,
  });
};

export const useTextReactionMutations = (getTarget: () => TextReactionTarget) => {
  const createPostReaction = useZeroMutation(() => ({
    mutator: mutators.postReaction.create,
    errorMessage: m.text_reactions_add_failed(),
  }));
  const deletePostReaction = useZeroMutation(() => ({
    mutator: mutators.postReaction.deleteById,
    errorMessage: m.text_reactions_remove_failed(),
  }));
  const createCommentReaction = useZeroMutation(() => ({
    mutator: mutators.commentReaction.create,
    errorMessage: m.text_reactions_add_failed(),
  }));
  const deleteCommentReaction = useZeroMutation(() => ({
    mutator: mutators.commentReaction.deleteById,
    errorMessage: m.text_reactions_remove_failed(),
  }));

  const create = ({ target, emoji, anchor }: CreateOptions) => {
    const reaction = { emoji, id: createId(), createdAt: Date.now(), anchor };

    if (target.kind === "post") {
      void createPostReaction.mutate({ ...reaction, postId: target.id });
      return;
    }

    void createCommentReaction.mutate({ ...reaction, commentId: target.id });
  };

  const react = (emoji: string, anchor: TextAnchor) => {
    const target = getTarget();

    captureCardReaction({ target, action: "add", emoji });
    create({ target, emoji, anchor });
  };

  const unreact = (emoji: string, reactionId: string) => {
    const target = getTarget();

    captureCardReaction({ target, action: "remove", emoji });
    if (target.kind === "post") {
      void deletePostReaction.mutate({ id: reactionId, postId: target.id });
      return;
    }

    void deleteCommentReaction.mutate({ id: reactionId, commentId: target.id });
  };

  const reactFromSelection = (reaction: AnchorSurfaceReaction) => {
    const target = getTarget();

    captureSelectionReaction(target, reaction);
    create({ target, emoji: reaction.emoji, anchor: reaction.anchor });
  };

  return { react, unreact, reactFromSelection };
};
