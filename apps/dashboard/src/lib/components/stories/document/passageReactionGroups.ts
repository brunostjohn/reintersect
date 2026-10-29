import type { TextReactionGroup } from "$lib/components/textReactions/types";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  STORY_REACTION_WHOLE_STORY_KEY,
  type StoryPassageAnchor,
  StoryPassageAnchorSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, Order, pipe, Record, Schema } from "effect";
import {
  groupReactionActors,
  type MemberReactionActorSource,
  memberReactionActor,
} from "$lib/components/reactions/reactionActors";

export interface StoryReactionSource extends MemberReactionActorSource {
  readonly anchorKey: string;
  readonly gateKey: string;
}

export interface StoryPassageGroup extends TextReactionGroup {
  readonly passage: StoryPassageAnchor;
  readonly gate: StoryGate | null;
}

interface StoryPassageGroupsOptions {
  readonly reactions: ReadonlyArray<StoryReactionSource>;
  readonly viewerKey: string | undefined;
}

interface PassageReaction {
  readonly reaction: StoryReactionSource;
  readonly passage: StoryPassageAnchor;
}

const decodePassage = Schema.decodeUnknownOption(StoryPassageAnchorSchema);

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

const byPosition = Order.combineAll([
  Order.mapInput(Order.string, ({ passage }: StoryPassageGroup) => passage.blockId),
  Order.mapInput(Order.number, ({ passage }: StoryPassageGroup) => passage.start),
]);

const passageReaction = (reaction: StoryReactionSource) =>
  pipe(
    Option.liftPredicate(reaction, ({ anchorKey }) => anchorKey !== STORY_REACTION_WHOLE_STORY_KEY),
    Option.flatMap(({ anchor }) => decodePassage(anchor)),
    Option.map((passage): PassageReaction => ({ reaction, passage })),
  );

const groupRows = ({ reactions, viewerKey }: StoryPassageGroupsOptions) =>
  Array.map(groupReactionActors(reactions, memberReactionActor), ({ emoji, actors }) => ({
    emoji,
    actors,
    myReactionId: pipe(
      Array.findFirst(
        reactions,
        (reaction) =>
          reaction.emoji === emoji &&
          viewerKey !== undefined &&
          reaction.member?.user?.id === viewerKey,
      ),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  }));

export const storyPassageGroups = ({ reactions, viewerKey }: StoryPassageGroupsOptions) =>
  pipe(
    Array.filterMap(reactions, passageReaction),
    Array.groupBy(({ reaction }) => reaction.anchorKey),
    Record.values,
    Array.map(
      (members): StoryPassageGroup => ({
        key: members[0].reaction.anchorKey,
        anchor: members[0].passage,
        passage: members[0].passage,
        gate: Option.getOrNull(decodeGate(members[0].reaction.gateKey)),
        rows: groupRows({
          reactions: Array.map(members, ({ reaction }) => reaction),
          viewerKey,
        }),
      }),
    ),
    Array.sort(byPosition),
  );
