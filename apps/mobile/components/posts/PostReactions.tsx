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

type PostReactionSource = "reaction_chip" | "reaction_picker";

interface PostReactionTarget {
  postId: string;
  teamId?: string;
}

interface ReactionChange {
  emoji: string;
  source: PostReactionSource;
}

export const usePostReactionMutations = ({ postId, teamId }: PostReactionTarget) => {
  const z = useZero();

  const capture = (action: "add" | "remove", { emoji, source }: ReactionChange) =>
    captureMobileEvent("post_reaction_selected", {
      action,
      emoji,
      post_id: postId,
      source,
      target_circle_id: teamId,
    });

  const add = (change: ReactionChange) => {
    capture("add", change);
    runMutation(
      z.mutate(
        mutators.postReaction.create({
          createdAt: Date.now(),
          emoji: change.emoji,
          id: createId(),
          postId,
        }),
      ),
    );
  };

  const remove = (change: ReactionChange) => {
    capture("remove", change);
    runMutation(z.mutate(mutators.postReaction.delete({ emoji: change.emoji, postId })));
  };

  return { add, remove };
};

export interface PostReactionsProps extends PostReactionTarget {
  reactions: readonly TeamReactionActorSource[];
  withAddButton?: boolean;
  className?: string;
}

export const PostReactions = ({
  postId,
  teamId,
  reactions,
  withAddButton = true,
  className,
}: PostReactionsProps) => {
  const myMemberId = useMyMemberId();
  const { pickEmoji } = useEmojiPicker();
  const mutations = usePostReactionMutations({ postId, teamId });

  return (
    <ReactionList
      reactions={reactions}
      actorOf={teamReactionActor}
      myMemberId={myMemberId}
      onToggle={(emoji, isReacted) =>
        isReacted
          ? mutations.remove({ emoji, source: "reaction_chip" })
          : mutations.add({ emoji, source: "reaction_chip" })
      }
      onAdd={
        withAddButton
          ? () =>
              pickEmoji((emoji) => mutations.add({ emoji, source: "reaction_picker" }), {
                customEmoji: "reaction",
                teamId,
              })
          : undefined
      }
      className={className}
    />
  );
};
