import type { StoryWriteProblemKind } from "#stories/write/contract";
import type {
  SimulatedStoryBlock,
  StoryBlockView,
  StoryOpAt,
  StoryPassContext,
} from "#stories/write/types";
import { Array, DateTime, Duration, Match, Option, Record } from "effect";
import { passOwns } from "#stories/write/scope";
import {
  blockWordCount,
  isWriterProse,
  simulateOps,
  storyWordCount,
  writerWordCount,
} from "#stories/write/simulate";
import {
  STORY_CHART_KIND,
  STORY_HEADING_KIND,
  STORY_PRIVATE_SECTION_KIND,
  StoryPass,
} from "#stories/write/types";
import { opProblem } from "./problem.ts";

export const STORY_NOW_MAX_WORDS = 80;

export const STORY_GATED_NOW_MAX_SENTENCES = 3;

export const STORY_GATED_NOW_SENTENCE_MAX_WORDS = 25;

export const STORY_HISTORY_MAX_ENTRIES = 10;

export const STORY_HISTORY_ENTRY_MAX_WORDS = 30;

export const STORY_SECTION_MAX_WORDS = 120;

export const STORY_MAX_WRITER_WORDS = 450;

export const STORY_UPDATE_MAX_GROWTH_WORDS = 60;

export const STORY_MAX_WRITER_CHARTS = 3;

export const STORY_RAMP_UP = Duration.days(7);

export const STORY_PRIVATE_MAX_WRITER_WORDS = 150;

const INTRO_SECTION = "intro";

interface BlameOptions {
  readonly ops: ReadonlyArray<StoryOpAt>;
  readonly blocks: ReadonlyArray<SimulatedStoryBlock>;
  readonly kind: StoryWriteProblemKind;
  readonly message: string;
}

const blame = ({ ops, blocks, kind, message }: BlameOptions) => {
  const writers = Array.getSomes(Array.map(blocks, ({ writtenBy }) => writtenBy));

  return Array.filterMap(ops, (at) =>
    Option.liftPredicate(opProblem({ kind, at, message }), () => Array.contains(writers, at.index)),
  );
};

const wordsOf = (blocks: ReadonlyArray<SimulatedStoryBlock>) =>
  Array.reduce(blocks, 0, (total, block) => total + blockWordCount(block));

const nowProblems = (ops: ReadonlyArray<StoryOpAt>, writer: ReadonlyArray<SimulatedStoryBlock>) => {
  const ungated = Array.filter(writer, ({ region, gate }) => region === "now" && gate === null);
  const gated = Array.filter(writer, ({ region, gate }) => region === "now" && gate !== null);
  const nowWords = wordsOf(ungated);
  const gatedSentences = Array.flatMap(gated, (block) =>
    Array.map(block.sentences, ({ text }) => ({ block, words: storyWordCount(text) })),
  );

  return [
    ...(nowWords > STORY_NOW_MAX_WORDS
      ? blame({
          ops,
          blocks: ungated,
          kind: "nowBudget",
          message: `Now would hold ${nowWords} words; keep it to ${STORY_NOW_MAX_WORDS}.`,
        })
      : []),
    ...(gatedSentences.length > STORY_GATED_NOW_MAX_SENTENCES
      ? blame({
          ops,
          blocks: gated,
          kind: "gatedNowBudget",
          message: `Now would hold ${gatedSentences.length} gated sentences; the limit is ${STORY_GATED_NOW_MAX_SENTENCES}.`,
        })
      : []),
    ...Array.flatMap(gatedSentences, ({ block, words }) =>
      words > STORY_GATED_NOW_SENTENCE_MAX_WORDS
        ? blame({
            ops,
            blocks: [block],
            kind: "gatedNowBudget",
            message: `a gated Now sentence would have ${words} words; keep it to ${STORY_GATED_NOW_SENTENCE_MAX_WORDS}.`,
          })
        : [],
    ),
  ];
};

const historyProblems = (
  ops: ReadonlyArray<StoryOpAt>,
  writer: ReadonlyArray<SimulatedStoryBlock>,
) => {
  const entries = Array.filter(writer, ({ region }) => region === "history");

  return [
    ...(entries.length > STORY_HISTORY_MAX_ENTRIES
      ? blame({
          ops: Array.filter(ops, ({ op }) => op.kind === "AddHistory"),
          blocks: entries,
          kind: "historyFull",
          message: `History would hold ${entries.length} entries; the limit is ${STORY_HISTORY_MAX_ENTRIES}. Fold 2 or more older entries into one with FoldHistory in this update.`,
        })
      : []),
    ...Array.flatMap(entries, (entry) => {
      const words = blockWordCount(entry);

      return words > STORY_HISTORY_ENTRY_MAX_WORDS
        ? blame({
            ops,
            blocks: [entry],
            kind: "historyBudget",
            message: `a History entry would have ${words} words; keep each to ${STORY_HISTORY_ENTRY_MAX_WORDS}.`,
          })
        : [];
    }),
  ];
};

const sectionProblems = (
  ops: ReadonlyArray<StoryOpAt>,
  simulated: ReadonlyArray<SimulatedStoryBlock>,
) => {
  const body = Array.filter(simulated, ({ region }) => region === "body");
  const [, sectionIds] = Array.mapAccum(
    body,
    INTRO_SECTION,
    (current: string, { blockId, kind }: SimulatedStoryBlock) =>
      Match.value(kind).pipe(
        Match.when(STORY_HEADING_KIND, () => [blockId, blockId] as const),
        Match.when(STORY_PRIVATE_SECTION_KIND, () => [current, blockId] as const),
        Match.orElse(() => [current, current] as const),
      ),
  );
  const sections = Array.groupBy(Array.zip(body, sectionIds), ([, sectionId]) => sectionId);

  return Array.flatMap(Record.values(sections), (members) => {
    const writer = Array.filter(
      Array.map(members, ([block]) => block),
      isWriterProse,
    );
    const words = wordsOf(writer);

    return words > STORY_SECTION_MAX_WORDS
      ? blame({
          ops,
          blocks: writer,
          kind: "sectionBudget",
          message: `a body section would hold ${words} writer words; keep each section to ${STORY_SECTION_MAX_WORDS}.`,
        })
      : [];
  });
};

const chartProblems = (
  ops: ReadonlyArray<StoryOpAt>,
  simulated: ReadonlyArray<SimulatedStoryBlock>,
) => {
  const charts = Array.filter(
    simulated,
    ({ kind, owner }) => kind === STORY_CHART_KIND && owner === "writer",
  );

  return charts.length > STORY_MAX_WRITER_CHARTS
    ? blame({
        ops,
        blocks: charts,
        kind: "chartBudget",
        message: `the story would hold ${charts.length} writer charts; the limit is ${STORY_MAX_WRITER_CHARTS}.`,
      })
    : [];
};

interface GrowthAllowanceOptions {
  readonly blocks: ReadonlyArray<StoryBlockView>;
  readonly storyCreatedAt: DateTime.Utc;
  readonly now: DateTime.Utc;
}

export const growthAllowance = ({ blocks, storyCreatedAt, now }: GrowthAllowanceOptions) => {
  const words = writerWordCount(blocks);
  const remaining = Math.max(0, STORY_MAX_WRITER_WORDS - words);
  const young = DateTime.greaterThan(storyCreatedAt, DateTime.subtractDuration(now, STORY_RAMP_UP));

  return {
    words,
    remaining,
    allowed: young ? remaining : Math.min(STORY_UPDATE_MAX_GROWTH_WORDS, remaining),
  };
};

interface GrowthProblemsOptions {
  readonly ctx: StoryPassContext;
  readonly ops: ReadonlyArray<StoryOpAt>;
  readonly simulated: ReadonlyArray<SimulatedStoryBlock>;
}

interface GrowersOptions {
  readonly ctx: StoryPassContext;
  readonly ops: ReadonlyArray<StoryOpAt>;
  readonly count: (blocks: ReadonlyArray<StoryBlockView>) => number;
}

const growersOf = ({ ctx, ops, count }: GrowersOptions) => {
  const before = count(ctx.blocks);
  const totals = Array.map(ops, (_, position) =>
    count(simulateOps({ blocks: ctx.blocks, ops: Array.take(ops, position + 1), pass: ctx.pass })),
  );

  return Array.filterMap(
    Array.zip(ops, Array.zip(totals, [before, ...totals])),
    ([at, [total, previous]]) => Option.liftPredicate(at, () => total > previous),
  );
};

export const privateWordCount = (pass: StoryPass, blocks: ReadonlyArray<StoryBlockView>) =>
  writerWordCount(Array.filter(blocks, ({ gate }) => gate !== null && passOwns(pass, gate)));

const privateProblems = ({ ctx, ops, simulated }: GrowthProblemsOptions) => {
  const count = (blocks: ReadonlyArray<StoryBlockView>) => privateWordCount(ctx.pass, blocks);
  const before = count(ctx.blocks);
  const after = count(simulated);

  return after > STORY_PRIVATE_MAX_WRITER_WORDS && after > before
    ? Array.map(growersOf({ ctx, ops, count }), (at) =>
        opProblem({
          kind: "privateBudget",
          at,
          message: `this update would leave ${after} private words for the people this pass writes for; the limit is ${STORY_PRIVATE_MAX_WRITER_WORDS}. Revise, fold or delete older private text instead of adding to it.`,
        }),
      )
    : [];
};

const growthProblems = ({ ctx, ops, simulated }: GrowthProblemsOptions) => {
  const { words: before, remaining, allowed } = growthAllowance(ctx);
  const after = writerWordCount(simulated);
  const growth = after - before;
  const growers = growersOf({ ctx, ops, count: writerWordCount });
  const message =
    after > STORY_MAX_WRITER_WORDS
      ? `the story would hold ${after} writer words; the limit is ${STORY_MAX_WRITER_WORDS}, so this update can add ${remaining} more. Fold, cut or leave out material.`
      : `this update adds ${growth} writer words; one update may add at most ${allowed}. Cut or leave out material.`;

  return growth > allowed
    ? Array.map(growers, (at) =>
        opProblem({
          kind: after > STORY_MAX_WRITER_WORDS ? "totalBudget" : "growthBudget",
          at,
          message,
        }),
      )
    : [];
};

export const budgetProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const simulated = simulateOps({ blocks: ctx.blocks, ops, pass: ctx.pass });
  const writer = Array.filter(simulated, isWriterProse);

  return [
    ...nowProblems(ops, writer),
    ...historyProblems(ops, writer),
    ...sectionProblems(ops, simulated),
    ...chartProblems(ops, simulated),
    ...growthProblems({ ctx, ops, simulated }),
    ...(StoryPass.$is("Audience")(ctx.pass) ? [] : privateProblems({ ctx, ops, simulated })),
  ];
};
