import type {
  StoryChartPoint,
  StoryOp,
  StoryParagraph,
  SubmitStoryUpdate,
} from "#stories/write/contract";
import type { StoryOpAt } from "#stories/write/types";
import { Array, Match, Option, pipe, String } from "effect";
import {
  STORY_CHART_MAX_POINTS,
  STORY_CHART_MIN_POINTS,
  STORY_CHART_TITLE_MAX_WORDS,
  STORY_FOLD_MIN_ENTRIES,
  STORY_HISTORY_ENTRY_MAX_SENTENCES,
  STORY_NOW_MAX_PARAGRAPHS,
  STORY_PARAGRAPH_MAX_SENTENCES,
  STORY_RUN_MAX_MESSAGES,
  STORY_SUMMARY_MAX_WORDS,
  STORY_TITLE_MAX_WORDS,
  STORY_UPDATE_MAX_OPS,
  STORY_WHERE_STANDS_MAX_WORDS,
} from "#stories/write/contract";
import { storyOpSentences } from "#stories/write/ops";
import { storyWordCount } from "#stories/write/simulate";
import { countEmoji, SENTENCE_BREAK } from "#voice/check";
import { opProblem, quoted, updateProblem } from "./problem.ts";

const FRAGMENT_MIN_WORDS = 3;

const STARTS_UPPERCASE = /^\p{Lu}/u;

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

const NO_MAX = Number.POSITIVE_INFINITY;

const isOneEmoji = (emoji: string) =>
  Array.fromIterable(GRAPHEMES.segment(emoji.trim())).length === 1 && countEmoji(emoji) === 1;

export const holdsSeveralSentences = (text: string) => {
  const fragments = pipe(
    text.trim().split(SENTENCE_BREAK),
    Array.map((fragment) => fragment.trim()),
    Array.filter(String.isNonEmpty),
  );

  return Array.some(
    Array.zip(fragments, Array.drop(fragments, 1)),
    ([before, after]) =>
      storyWordCount(before) >= FRAGMENT_MIN_WORDS &&
      storyWordCount(after) >= FRAGMENT_MIN_WORDS &&
      STARTS_UPPERCASE.test(after),
  );
};

interface CountOptions {
  readonly label: string;
  readonly count: number;
  readonly min: number;
  readonly max: number;
}

const countProblem = ({ label, count, min, max }: CountOptions) =>
  Option.liftPredicate(
    `${label}: ${count}, expected ${max === NO_MAX ? `at least ${min}` : `${min} to ${max}`}.`,
    () => count < min || count > max,
  );

const paragraphProblems = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.filterMap(paragraphs, ({ sentences }, index) =>
    countProblem({
      label: `sentences in paragraph ${index + 1}`,
      count: sentences.length,
      min: 1,
      max: STORY_PARAGRAPH_MAX_SENTENCES,
    }),
  );

const paragraphsProblems = (paragraphs: ReadonlyArray<StoryParagraph>, max: number) => [
  ...Option.toArray(countProblem({ label: "paragraphs", count: paragraphs.length, min: 1, max })),
  ...paragraphProblems(paragraphs),
];

const historySentencesProblem = (count: number) =>
  countProblem({ label: "sentences", count, min: 1, max: STORY_HISTORY_ENTRY_MAX_SENTENCES });

const chartPointProblems = (points: ReadonlyArray<StoryChartPoint>) => {
  const labels = Array.map(points, ({ label }) => label.trim().toLowerCase());

  return Array.getSomes([
    countProblem({
      label: "chart points",
      count: points.length,
      min: STORY_CHART_MIN_POINTS,
      max: STORY_CHART_MAX_POINTS,
    }),
    Option.liftPredicate("every chart point needs a label.", () =>
      Array.some(labels, String.isEmpty),
    ),
    Option.liftPredicate(
      "chart point labels must be unique.",
      () => Array.dedupe(labels).length !== labels.length,
    ),
  ]);
};

const fieldProblems = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminatorsExhaustive("kind")({
      RewriteNow: ({ paragraphs }) => paragraphsProblems(paragraphs, STORY_NOW_MAX_PARAGRAPHS),
      AddGatedNowSentence: () => Array.empty<string>(),
      AddHistory: ({ sentences }) => Option.toArray(historySentencesProblem(sentences.length)),
      FoldHistory: ({ blockIds, sentences }) =>
        Array.getSomes([
          countProblem({
            label: "distinct blockIds",
            count: Array.dedupe(blockIds).length,
            min: STORY_FOLD_MIN_ENTRIES,
            max: NO_MAX,
          }),
          historySentencesProblem(sentences.length),
        ]),
      ReviseBlock: ({ paragraphs }) => paragraphsProblems(paragraphs, NO_MAX),
      InsertSection: ({ heading, paragraphs }) => [
        ...paragraphsProblems(paragraphs, NO_MAX),
        ...Option.toArray(
          Option.liftPredicate(
            "heading is empty; use null for no heading.",
            () => heading !== null && String.isEmpty(heading.trim()),
          ),
        ),
      ],
      DeleteBlock: () => Array.empty<string>(),
      SetStatus: ({ whereStands, evidence }) =>
        Array.getSomes([
          Option.flatMap(Option.fromNullable(whereStands), ({ text }) =>
            countProblem({
              label: "whereStands words",
              count: storyWordCount(text),
              min: 1,
              max: STORY_WHERE_STANDS_MAX_WORDS,
            }),
          ),
          countProblem({
            label: "evidence keys behind the phase",
            count: Array.dedupe(evidence).length,
            min: 1,
            max: NO_MAX,
          }),
        ]),
      Retitle: ({ title, emoji }) =>
        Array.getSomes([
          countProblem({
            label: "title words",
            count: storyWordCount(title),
            min: 1,
            max: STORY_TITLE_MAX_WORDS,
          }),
          Option.liftPredicate("emoji must be exactly one emoji.", () => !isOneEmoji(emoji)),
        ]),
      InsertChart: ({ title, data }) => [
        ...Option.toArray(
          countProblem({
            label: "chart title words",
            count: storyWordCount(title.text),
            min: 1,
            max: STORY_CHART_TITLE_MAX_WORDS,
          }),
        ),
        ...(data.source === "evidence" ? chartPointProblems(data.points) : []),
      ],
      InsertMessageRun: ({ heading, messages }) =>
        Array.getSomes([
          countProblem({
            label: "distinct messages",
            count: Array.dedupe(messages).length,
            min: 1,
            max: STORY_RUN_MAX_MESSAGES,
          }),
          Option.liftPredicate(
            "messages lists a key more than once.",
            () => Array.dedupe(messages).length !== messages.length,
          ),
          Option.liftPredicate(
            "heading is empty; use null for no heading.",
            () => heading !== null && String.isEmpty(heading.trim()),
          ),
        ]),
    }),
  );

const sentenceProblems = (at: StoryOpAt) =>
  Array.flatMap(storyOpSentences(at.op), ({ text }) =>
    Array.getSomes([
      Option.liftPredicate(
        opProblem({ kind: "shape", at, message: "a sentence has no text." }),
        () => String.isEmpty(text.trim()),
      ),
      Option.liftPredicate(
        opProblem({
          kind: "multipleSentences",
          at,
          message: `${quoted(text)} holds more than one sentence. Split it so each sentence carries its own cites.`,
        }),
        () => holdsSeveralSentences(text),
      ),
    ]),
  );

export const shapeProblems = (update: SubmitStoryUpdate, ops: ReadonlyArray<StoryOpAt>) => [
  ...Array.flatMap(ops, (at) => [
    ...Option.toArray(
      Option.liftPredicate(
        opProblem({
          kind: "shape",
          at,
          message: `submit at most ${STORY_UPDATE_MAX_OPS} ops; merge this one or leave it out.`,
        }),
        () => at.index >= STORY_UPDATE_MAX_OPS,
      ),
    ),
    ...Array.map(fieldProblems(at.op), (message) => opProblem({ kind: "shape", at, message })),
    ...sentenceProblems(at),
  ]),
  ...Option.toArray(
    Option.map(
      countProblem({
        label: "summary words",
        count: storyWordCount(update.summary),
        min: 1,
        max: STORY_SUMMARY_MAX_WORDS,
      }),
      (message) => updateProblem("shape", message),
    ),
  ),
];
