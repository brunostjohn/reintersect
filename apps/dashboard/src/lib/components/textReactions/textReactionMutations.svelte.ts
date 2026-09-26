import type { TextReactionGroup, TextReactionTarget } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { analytics } from "$lib/analytics";
import { useZeroMutation } from "$lib/components/zero";

type ReactionAction = "add" | "remove";

interface CaptureOptions {
  target: TextReactionTarget;
  action: ReactionAction;
  emoji: string;
}

const captureReaction = ({ target, action, emoji }: CaptureOptions) => {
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

const myReactionId = (group: TextReactionGroup, emoji: string) =>
  pipe(
    Array.findFirst(group.rows, (row) => row.emoji === emoji),
    Option.flatMapNullable(({ myReactionId: id }) => id),
  );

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

  const react = (group: TextReactionGroup, emoji: string) => {
    if (Option.isSome(myReactionId(group, emoji))) return;

    const target = getTarget();
    const reaction = { emoji, id: createId(), createdAt: Date.now(), anchor: group.anchor };

    captureReaction({ target, action: "add", emoji });
    if (target.kind === "post") {
      void createPostReaction.mutate({ ...reaction, postId: target.id });
      return;
    }

    void createCommentReaction.mutate({ ...reaction, commentId: target.id });
  };

  const unreact = (group: TextReactionGroup, emoji: string) => {
    const reactionId = myReactionId(group, emoji);
    if (Option.isNone(reactionId)) return;

    const target = getTarget();

    captureReaction({ target, action: "remove", emoji });
    if (target.kind === "post") {
      void deletePostReaction.mutate({ id: reactionId.value, postId: target.id });
      return;
    }

    void deleteCommentReaction.mutate({ id: reactionId.value, commentId: target.id });
  };

  return { react, unreact };
};
