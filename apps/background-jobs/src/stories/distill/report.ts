import type { StoryBlockView } from "#stories/write/types";
import type { DistillPassReport, DistillStory, NowCheck } from "./types.ts";
import { Array, Effect, Number, Option } from "effect";
import { recordStoryTaskCall } from "#stories/task/log";
import { passGateKey } from "#stories/write/cursor";
import { STORY_WRITER_SKIPPED_MODEL } from "#stories/write/idle";
import { passWrites } from "#stories/write/scope";
import {
  blockWordCount,
  isWriterProse,
  replacedByRewriteNow,
  writerWordCount,
} from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";
import {
  STORY_HISTORY_MAX_ENTRIES,
  STORY_MAX_WRITER_WORDS,
  STORY_NOW_MAX_WORDS,
} from "#stories/write/validate/budgets";
import { STORY_DISTILL_PROMPT_VERSION } from "./prompt.ts";

const REGIONS = ["now", "history", "body"] as const;

const ownBlocks = (report: DistillPassReport, blocks: ReadonlyArray<StoryBlockView>) =>
  StoryPass.$is("Audience")(report.pass)
    ? blocks
    : Array.filter(blocks, ({ gate }) => passWrites(report.pass, gate));

const regionWords = (blocks: ReadonlyArray<StoryBlockView>) =>
  Array.map(REGIONS, (region) => {
    const inRegion = Array.filter(blocks, (block) => block.region === region);

    return {
      region,
      words: Number.sumAll(Array.map(inRegion, blockWordCount)),
      writerWords: writerWordCount(inRegion),
    };
  });

export const isOverBudget = (blocks: ReadonlyArray<StoryBlockView>) => {
  const writer = Array.filter(blocks, isWriterProse);

  return (
    writerWordCount(writer) > STORY_MAX_WRITER_WORDS ||
    Number.sumAll(Array.map(Array.filter(writer, replacedByRewriteNow), blockWordCount)) >
      STORY_NOW_MAX_WORDS ||
    Array.filter(writer, ({ region }) => region === "history").length > STORY_HISTORY_MAX_ENTRIES
  );
};

export const storyWriterWords = (
  reports: ReadonlyArray<DistillPassReport>,
  side: "before" | "after",
) =>
  Number.sumAll(Array.map(reports, (report) => writerWordCount(ownBlocks(report, report[side]))));

export const lengthReport = (reports: ReadonlyArray<DistillPassReport>, now: NowCheck) => ({
  stage: "length",
  overBudget: Array.some(reports, ({ after }) => isOverBudget(after)),
  now,
  passes: Array.map(reports, (report) => ({
    gateKey: passGateKey(report.pass),
    erasFolded: report.erasFolded,
    citationsRemoved: report.citationsRemoved,
    opsApplied: report.applied.applied.length,
    opsDropped: report.applied.dropped.length,
    before: regionWords(ownBlocks(report, report.before)),
    after: regionWords(ownBlocks(report, report.after)),
  })),
});

export interface RecordDistillStageOptions {
  readonly story: DistillStory;
  readonly output: Readonly<Record<string, unknown>>;
}

export const recordDistillStage = Effect.fn("stories.distill.recordStage")(function* ({
  story,
  output,
}: RecordDistillStageOptions) {
  yield* recordStoryTaskCall({
    privacy: false,
    row: {
      organizationId: story.organizationId,
      storyId: story.storyId,
      task: "distill",
      model: STORY_WRITER_SKIPPED_MODEL,
      promptVersion: STORY_DISTILL_PROMPT_VERSION,
      input: Option.none(),
      output: Option.some(output),
      outcome: "accepted",
      problems: [],
      costUsd: null,
      latencyMs: 0,
    },
  });
});
