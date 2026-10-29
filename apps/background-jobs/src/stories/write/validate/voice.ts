import type {
  StoryOp,
  StoryParagraph,
  StorySentence,
  SubmitStoryUpdate,
} from "#stories/write/contract";
import type { StoryOpAt } from "#stories/write/types";
import { Array, Match, Option } from "effect";
import { STORY_PROSE } from "#stories/config";
import { storyOpSentences } from "#stories/write/ops";
import { proseFeedback, proseViolations } from "#voice/check";
import { scrubDashes } from "#voice/scrub";
import { opProblem, quoted, updateProblem } from "./problem.ts";
import { scrubOutsideQuotes, withoutQuotes } from "./quotes.ts";

const opTexts = (op: StoryOp) => [
  ...Array.map(storyOpSentences(op), ({ text }) => withoutQuotes(text)),
  ...(op.kind === "InsertSection" || op.kind === "InsertMessageRun"
    ? Option.toArray(Option.fromNullable(op.heading))
    : []),
  ...(op.kind === "Retitle" ? [op.title] : []),
];

const feedbackFor = (text: string) =>
  Array.map(
    proseViolations(text, STORY_PROSE),
    (violation) => `${quoted(text)}: ${proseFeedback([violation])}`,
  );

export const voiceProblems = (update: SubmitStoryUpdate, ops: ReadonlyArray<StoryOpAt>) => [
  ...Array.flatMap(ops, (at) =>
    Array.map(Array.flatMap(opTexts(at.op), feedbackFor), (message) =>
      opProblem({ kind: "voice", at, message }),
    ),
  ),
  ...Array.map(feedbackFor(update.summary), (message) =>
    updateProblem("voice", `summary ${message}`),
  ),
];

const scrubSentence = (sentence: StorySentence) => ({
  ...sentence,
  text: scrubOutsideQuotes(sentence.text, scrubDashes),
});

const scrubParagraphs = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.map(paragraphs, ({ sentences }) => ({ sentences: Array.map(sentences, scrubSentence) }));

const scrubOp = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminatorsExhaustive("kind")({
      RewriteNow: (rewrite) => ({
        ...rewrite,
        paragraphs: scrubParagraphs(rewrite.paragraphs),
        why: scrubDashes(rewrite.why),
      }),
      AddGatedNowSentence: (add) => ({ ...add, sentence: scrubSentence(add.sentence) }),
      AddHistory: (add) => ({ ...add, sentences: Array.map(add.sentences, scrubSentence) }),
      FoldHistory: (fold) => ({ ...fold, sentences: Array.map(fold.sentences, scrubSentence) }),
      ReviseBlock: (revise) => ({
        ...revise,
        paragraphs: scrubParagraphs(revise.paragraphs),
        why: scrubDashes(revise.why),
      }),
      InsertSection: (insert) => ({
        ...insert,
        heading: Option.getOrNull(Option.map(Option.fromNullable(insert.heading), scrubDashes)),
        paragraphs: scrubParagraphs(insert.paragraphs),
      }),
      DeleteBlock: (remove) => ({ ...remove, why: scrubDashes(remove.why) }),
      SetStatus: (status) => ({
        ...status,
        whereStands: Option.getOrNull(
          Option.map(Option.fromNullable(status.whereStands), scrubSentence),
        ),
        why: scrubDashes(status.why),
      }),
      Retitle: (retitle) => ({
        ...retitle,
        title: scrubDashes(retitle.title),
        why: scrubDashes(retitle.why),
      }),
      InsertChart: (chart) => ({
        ...chart,
        title: scrubSentence(chart.title),
        data:
          chart.data.source === "evidence"
            ? {
                ...chart.data,
                points: Array.map(chart.data.points, (point) => ({
                  ...point,
                  label: scrubDashes(point.label),
                })),
              }
            : chart.data,
      }),
      InsertMessageRun: (run) => ({
        ...run,
        heading: Option.getOrNull(Option.map(Option.fromNullable(run.heading), scrubDashes)),
        narration: scrubSentence(run.narration),
      }),
    }),
  );

export const finalizeVoice = (update: SubmitStoryUpdate) => ({
  ops: Array.map(update.ops, scrubOp),
  summary: scrubDashes(update.summary),
});
