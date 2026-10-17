import type { ReactionGroup } from "@/components/reactions/reactionActors";

const QUICK_REACTIONS = ["❤️", "👍", "😂", "🎉", "👀"] as const;

export interface ReactedWithOptions {
  readonly reactions: ReadonlyArray<ReactionGroup>;
  readonly emoji: string;
  readonly memberId: string;
}

export interface QuickReaction {
  readonly emoji: string;
  readonly reacted: boolean;
}

export const reactedWith = ({ reactions, emoji, memberId }: ReactedWithOptions) =>
  reactions.some(
    (group) =>
      group.emoji === emoji &&
      group.actors.some((actor) => actor.memberId === memberId && actor.hasWholeReaction),
  );

export const quickReactions = (reactions: ReadonlyArray<ReactionGroup>, memberId: string) =>
  QUICK_REACTIONS.map((emoji) => ({ emoji, reacted: reactedWith({ reactions, emoji, memberId }) }));
