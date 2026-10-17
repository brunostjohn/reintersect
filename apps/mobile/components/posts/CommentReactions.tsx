import type { TeamReactionActorSource } from "@/components/reactions/reactionActors";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { ReactionList } from "@/components/reactions/ReactionList";
import { teamReactionActor } from "@/components/reactions/reactionActors";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

export interface CommentReactionsProps {
  commentId: string;
  postId: string;
  reactions: readonly TeamReactionActorSource[];
  className?: string;
}

export const CommentReactions = ({
  commentId,
  postId,
  reactions,
  className,
}: CommentReactionsProps) => {
  const z = useZero();
  const myMemberId = useMyMemberId();
  const { pickEmoji } = useEmojiPicker();

  const capture = (
    action: "add" | "remove",
    emoji: string,
    source: "reaction_chip" | "reaction_picker",
  ) =>
    captureMobileEvent("comment_reaction_selected", {
      action,
      comment_id: commentId,
      emoji,
      post_id: postId,
      source,
    });

  const createReaction = (emoji: string) => {
    runMutation(
      z.mutate(
        mutators.commentReaction.create({
          createdAt: Date.now(),
          emoji,
          commentId,
          id: createId(),
        }),
      ),
    );
  };

  const handleToggle = (emoji: string, isReacted: boolean) => {
    if (isReacted) {
      capture("remove", emoji, "reaction_chip");
      runMutation(z.mutate(mutators.commentReaction.delete({ emoji, commentId })));
      return;
    }

    capture("add", emoji, "reaction_chip");
    createReaction(emoji);
  };

  return (
    <ReactionList
      reactions={reactions}
      actorOf={teamReactionActor}
      myMemberId={myMemberId}
      onToggle={handleToggle}
      onAdd={() =>
        pickEmoji(
          (emoji) => {
            capture("add", emoji, "reaction_picker");
            createReaction(emoji);
          },
          { customEmoji: "reaction" },
        )
      }
      size="compact"
      className={className}
    />
  );
};
