import type { StoryPhase, StorySourceKind } from "@reintersect/effect/schema";
import type { StoryTaskResult } from "#stories/task/types";
import { type Array, Data, type Option, Schema } from "effect";

export const STORY_THEME_VERDICTS = ["new_story", "joins_story", "one_off", "small_talk"] as const;

const UnitHandleSchema = Schema.String.annotations({ description: "A unit id, such as u3" });

const StoryHandleSchema = Schema.String.annotations({ description: "A story id, such as s2" });

export const StoryThemeJudgeClusterSchema = Schema.Struct({
  cluster: Schema.String.annotations({ description: "The cluster id, such as c1" }),
  verdict: Schema.Literal(...STORY_THEME_VERDICTS).annotations({
    description:
      "What the cluster is: a new story, part of a listed story, a one-off or small talk",
  }),
  story: Schema.NullOr(Schema.String).annotations({
    description:
      "The id of the listed story the cluster joins, such as s2; null unless joins_story",
  }),
  title: Schema.NullOr(Schema.String).annotations({
    description: "The new story's title, at most 5 words in sentence case; null unless new_story",
  }),
  emoji: Schema.NullOr(Schema.String).annotations({
    description: "One emoji for the new story; null unless new_story",
  }),
  longRunning: Schema.Number.annotations({
    description: "How likely the theme keeps going for weeks, from 0 to 1",
  }),
  confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
  outliers: Schema.Array(UnitHandleSchema).annotations({
    description:
      "The ids of units in this cluster that don't belong to its theme; for one_off or small_talk, the units that are ongoing work instead",
  }),
  splitInto: Schema.Array(
    Schema.Struct({
      title: Schema.String.annotations({
        description: "The theme's title, at most 5 words in sentence case",
      }),
      emoji: Schema.String.annotations({ description: "One emoji for this theme" }),
      units: Schema.Array(UnitHandleSchema).annotations({
        description: "The ids of this cluster's units in the theme, at least 2",
      }),
    }).annotations({ description: "One distinct theme inside the cluster" }),
  ).annotations({
    description: "The 2 to 4 distinct themes the cluster holds; empty when it holds one",
  }),
  reason: Schema.String.annotations({ description: "Why, in at most 25 words" }),
});

export const StoryThemeJudgeOutputSchema = Schema.Struct({
  clusters: Schema.Array(StoryThemeJudgeClusterSchema).annotations({
    description: "One judgement for every cluster",
  }),
  mergeHints: Schema.Array(
    Schema.Struct({
      keep: StoryHandleSchema,
      absorb: StoryHandleSchema,
      confidence: Schema.Number.annotations({ description: "How sure you are, from 0 to 1" }),
    }).annotations({ description: "Two listed stories that follow the same theme" }),
  ).annotations({ description: "Listed stories that should become one; usually empty" }),
});

export type StoryThemeJudgeCluster = typeof StoryThemeJudgeClusterSchema.Type;

export type StoryThemeJudgeOutput = typeof StoryThemeJudgeOutputSchema.Type;

export interface ThemeJudgeUnit {
  readonly id: string;
  readonly kind: StorySourceKind;
  readonly title: string;
  readonly line: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly circleName: Option.Option<string>;
  readonly peopleCount: number;
}

export interface ThemeJudgeCluster {
  readonly units: Array.NonEmptyReadonlyArray<ThemeJudgeUnit>;
  readonly entities: ReadonlyArray<string>;
  readonly storyIds: ReadonlyArray<string>;
}

export type ThemeJudgeSteer = Data.TaggedEnum<{
  Renamed: { readonly from: string };
  SplitFrom: { readonly title: string };
  Merged: { readonly title: string };
}>;

export const ThemeJudgeSteer = Data.taggedEnum<ThemeJudgeSteer>();

export interface ThemeJudgeStory {
  readonly id: string;
  readonly title: string;
  readonly emoji: Option.Option<string>;
  readonly now: Option.Option<string>;
  readonly phase: StoryPhase;
  readonly recentSourceTitles: ReadonlyArray<string>;
  readonly steers: ReadonlyArray<ThemeJudgeSteer>;
  readonly dismissed: boolean;
}

export interface DismissedStoryTitle {
  readonly id: string;
  readonly title: string;
}

export interface ThemeJudgeHandledUnit {
  readonly handle: string;
  readonly unit: ThemeJudgeUnit;
}

export interface ThemeJudgeHandledStory {
  readonly handle: string;
  readonly story: ThemeJudgeStory;
}

export interface ThemeJudgeHandledCluster {
  readonly handle: string;
  readonly cluster: ThemeJudgeCluster;
  readonly units: Array.NonEmptyReadonlyArray<ThemeJudgeHandledUnit>;
  readonly storyHandles: ReadonlyArray<string>;
}

export interface ThemeJudgeHandles {
  readonly clusters: ReadonlyArray<ThemeJudgeHandledCluster>;
  readonly stories: ReadonlyArray<ThemeJudgeHandledStory>;
}

export interface ThemeJudgeInput {
  readonly clusters: ReadonlyArray<ThemeJudgeCluster>;
  readonly stories: ReadonlyArray<ThemeJudgeStory>;
}

export type ThemeJudgeVerdict = Data.TaggedEnum<{
  NewStory: { readonly title: string; readonly emoji: string };
  JoinsStory: { readonly storyId: string };
  Absorbed: { readonly storyId: string };
  OneOff: Record<never, never>;
  SmallTalk: Record<never, never>;
}>;

export const ThemeJudgeVerdict = Data.taggedEnum<ThemeJudgeVerdict>();

export type ThemeJudgeSplit = Data.TaggedEnum<{
  NewTheme: {
    readonly title: string;
    readonly emoji: string;
    readonly unitIds: ReadonlyArray<string>;
  };
  Absorbed: { readonly storyId: string; readonly unitIds: ReadonlyArray<string> };
}>;

export const ThemeJudgeSplit = Data.taggedEnum<ThemeJudgeSplit>();

export interface ThemeJudgeClusterResult {
  readonly cluster: ThemeJudgeCluster;
  readonly verdict: ThemeJudgeVerdict;
  readonly thresholded: boolean;
  readonly confidence: number;
  readonly longRunning: number;
  readonly outlierIds: ReadonlyArray<string>;
  readonly splits: ReadonlyArray<ThemeJudgeSplit>;
  readonly reason: string;
}

export interface ThemeJudgeMergeHint {
  readonly keepStoryId: string;
  readonly absorbStoryId: string;
  readonly confidence: number;
}

export interface ThemeJudgeResult extends Omit<StoryTaskResult<StoryThemeJudgeOutput>, "value"> {
  readonly clusters: ReadonlyArray<ThemeJudgeClusterResult>;
  readonly mergeHints: ReadonlyArray<ThemeJudgeMergeHint>;
}
