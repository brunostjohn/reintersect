import type { MemberReactionActorSource } from "$lib/components/reactions/reactionActors";
import { STORY_REACTION_WHOLE_STORY_KEY } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Order } from "effect";

export interface StoryReactionSource {
  readonly id: string;
  readonly emoji: string;
  readonly anchorKey: string;
  readonly memberId: string;
  readonly member?: MemberReactionActorSource["member"];
}

interface TimedReaction {
  readonly id: string;
  readonly createdAt: number;
}

const OLDEST_FIRST = Order.combine(
  Order.mapInput(Order.number, ({ createdAt }: TimedReaction) => createdAt),
  Order.mapInput(Order.string, ({ id }: TimedReaction) => id),
);

export const storyReactionsOldestFirst = <T extends TimedReaction>(reactions: ReadonlyArray<T>) =>
  Array.sort(reactions, OLDEST_FIRST);

interface StoryLevelReactionsOptions<T extends StoryReactionSource> {
  readonly reactions: ReadonlyArray<T>;
  readonly orphanedAnchorKeys: ReadonlySet<string>;
}

export const storyLevelReactions = <T extends StoryReactionSource>({
  reactions,
  orphanedAnchorKeys,
}: StoryLevelReactionsOptions<T>) =>
  Array.filter(
    reactions,
    ({ anchorKey }) =>
      anchorKey === STORY_REACTION_WHOLE_STORY_KEY || orphanedAnchorKeys.has(anchorKey),
  );

interface ViewerReactionsOptions<T extends StoryReactionSource>
  extends StoryLevelReactionsOptions<T> {
  readonly viewerId: string;
  readonly emoji: string;
}

export const viewerStoryReactions = <T extends StoryReactionSource>({
  viewerId,
  emoji,
  ...options
}: ViewerReactionsOptions<T>) =>
  Array.filter(
    storyLevelReactions(options),
    (reaction) => reaction.memberId === viewerId && reaction.emoji === emoji,
  );

export const hasViewerStoryReaction = <T extends StoryReactionSource>(
  options: ViewerReactionsOptions<T>,
) =>
  Array.some(
    viewerStoryReactions(options),
    ({ anchorKey }) => anchorKey === STORY_REACTION_WHOLE_STORY_KEY,
  );
