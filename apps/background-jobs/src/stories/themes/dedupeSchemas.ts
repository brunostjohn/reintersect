import type { StoryTaskResult } from "#stories/task/types";
import { type Array, Data, type Option, Schema } from "effect";

const ItemHandleSchema = Schema.String.annotations({
  description: "An item id: a new story such as n1 or an existing story such as s2",
});

export const StoryDedupeGroupSchema = Schema.Struct({
  members: Schema.Array(ItemHandleSchema).annotations({
    description: "The ids of the items that follow one theme, at least 2",
  }),
  keep: Schema.String.annotations({
    description:
      "The id of the member whose title and emoji the story keeps; the existing story's id when the group holds one",
  }),
  confidence: Schema.Number.annotations({
    description: "How sure you are that the members follow one theme, from 0 to 1",
  }),
  reason: Schema.String.annotations({ description: "Why, in at most 25 words" }),
});

export const StoryDedupeOutputSchema = Schema.Struct({
  groups: Schema.Array(
    StoryDedupeGroupSchema.annotations({ description: "Items that follow the same theme" }),
  ).annotations({
    description: "The groups of items that follow the same theme; usually empty",
  }),
});

export type StoryDedupeGroup = typeof StoryDedupeGroupSchema.Type;

export type StoryDedupeOutput = typeof StoryDedupeOutputSchema.Type;

export interface DedupeSource {
  readonly title: string;
  readonly line: Option.Option<string>;
}

export interface DedupeCreation {
  readonly title: string;
  readonly emoji: Option.Option<string>;
  readonly sourceCount: number;
  readonly sources: ReadonlyArray<DedupeSource>;
}

export interface DedupeStory {
  readonly id: string;
  readonly title: string;
  readonly emoji: Option.Option<string>;
  readonly now: Option.Option<string>;
  readonly recentSourceTitles: ReadonlyArray<string>;
}

export interface DedupeInput {
  readonly creations: ReadonlyArray<DedupeCreation>;
  readonly stories: ReadonlyArray<DedupeStory>;
}

export interface DedupeHandledCreation {
  readonly handle: string;
  readonly index: number;
  readonly creation: DedupeCreation;
}

export interface DedupeHandledStory {
  readonly handle: string;
  readonly story: DedupeStory;
}

export interface DedupeHandles {
  readonly creations: ReadonlyArray<DedupeHandledCreation>;
  readonly stories: ReadonlyArray<DedupeHandledStory>;
}

export type DuplicateGroup = Data.TaggedEnum<{
  Merged: {
    readonly keep: number;
    readonly members: Array.NonEmptyReadonlyArray<number>;
    readonly confidence: number;
    readonly reason: string;
  };
  JoinsStory: {
    readonly storyId: string;
    readonly members: Array.NonEmptyReadonlyArray<number>;
    readonly confidence: number;
    readonly reason: string;
  };
}>;

export const DuplicateGroup = Data.taggedEnum<DuplicateGroup>();

export interface DuplicateJudgeResult extends Omit<StoryTaskResult<StoryDedupeOutput>, "value"> {
  readonly groups: ReadonlyArray<DuplicateGroup>;
}
