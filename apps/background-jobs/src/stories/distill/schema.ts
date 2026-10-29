import { STORY_GUIDANCE_KINDS } from "@reintersect/effect/schema";
import { STORY_GUIDANCE_TEXT_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Schema } from "effect";
import { STORY_HISTORY_ENTRY_MAX_SENTENCES, StorySentenceSchema } from "#stories/write/contract";
import { STORY_HISTORY_ENTRY_MAX_WORDS } from "#stories/write/validate/budgets";
import { STORY_ERA_MAX_CITES, STORY_MEMORY_FACT_MAX_WORDS } from "./contract.ts";

export const STORY_GUIDANCE_RETIRE_REASONS = [
  "superseded",
  "contradicted_by_evidence",
  "no_longer_relevant",
] as const;

const LineKeySchema = Schema.String.annotations({
  description: "A line key from <guidance>, such as g2",
});

const SteerKeySchema = Schema.String.annotations({
  description: "A steer key from <steers>, such as s3",
});

const LineTextSchema = Schema.String.annotations({
  description: `The line, one plain sentence of at most ${STORY_GUIDANCE_TEXT_MAX_LENGTH} characters`,
});

const SteerKeysSchema = Schema.Array(SteerKeySchema).annotations({
  description: "The keys of the steers the line comes from",
});

export const StoryGuidanceDistillSchema = Schema.Struct({
  keep: Schema.Array(LineKeySchema).annotations({
    description: "The keys of lines that stay as they are",
  }),
  update: Schema.Array(
    Schema.Struct({
      id: LineKeySchema,
      text: LineTextSchema,
      steerIds: SteerKeysSchema,
    }).annotations({ description: "A new text for one of your lines" }),
  ).annotations({ description: "Your lines whose text changes" }),
  add: Schema.Array(
    Schema.Struct({
      kind: Schema.Literal(...STORY_GUIDANCE_KINDS).annotations({
        description:
          "instruction for something to do or avoid, preference for a style people prefer, fact for something true about the theme",
      }),
      text: LineTextSchema,
      steerIds: SteerKeysSchema.annotations({
        description: "The keys of the steers the line comes from, at least 1",
      }),
    }).annotations({ description: "A new line" }),
  ).annotations({ description: "New lines" }),
  retire: Schema.Array(
    Schema.Struct({
      id: LineKeySchema,
      reason: Schema.Literal(...STORY_GUIDANCE_RETIRE_REASONS).annotations({
        description:
          "superseded when a newer steer replaces it, contradicted_by_evidence when a newer steer shows a fact is wrong, no_longer_relevant when it no longer applies",
      }),
    }).annotations({ description: "One of your lines to retire" }),
  ).annotations({ description: "Your lines to retire" }),
  memoryFacts: Schema.Array(
    Schema.Struct({
      steerId: SteerKeySchema,
      text: Schema.String.annotations({
        description: `One standalone sentence of at most ${STORY_MEMORY_FACT_MAX_WORDS} words`,
      }),
    }).annotations({ description: "A fact worth remembering outside this story" }),
  ).annotations({ description: "Facts worth remembering outside this story, or none" }),
});

export type StoryGuidanceDistill = typeof StoryGuidanceDistillSchema.Type;

export type StoryGuidanceRetireReason = (typeof STORY_GUIDANCE_RETIRE_REASONS)[number];

export const StoryHistoryErasSchema = Schema.Struct({
  eras: Schema.Array(
    Schema.Struct({
      era: Schema.String.annotations({ description: "The era key from <eras>, such as era1" }),
      sentences: Schema.Array(StorySentenceSchema).annotations({
        description: `The era's entry, 1 to ${STORY_HISTORY_ENTRY_MAX_SENTENCES} sentences and at most ${STORY_HISTORY_ENTRY_MAX_WORDS} words, citing at most ${STORY_ERA_MAX_CITES} keys from the era's list`,
      }),
    }).annotations({ description: "The entry for one era" }),
  ).annotations({ description: "One entry for every era in <eras>" }),
});

export type StoryHistoryEras = typeof StoryHistoryErasSchema.Type;
