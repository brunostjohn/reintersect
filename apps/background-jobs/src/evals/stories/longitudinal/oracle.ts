import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StoryOp, SubmitStoryUpdate } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { Array, Option, pipe } from "effect";
import { oracleUpdate } from "#evals/stories/write/oracle";
import { fixedTextBlocks } from "#stories/write/fixedText";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { markerLabelsOf, markerToken } from "#stories/write/markedText";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import { replacedByRewriteNow } from "#stories/write/simulate";
import { finalizeVoice, validateUpdate } from "#stories/write/validate/index";

export const LONGITUDINAL_ORACLE_MODEL = "oracle/newest-evidence-into-now-and-history";

export const ORACLE_DISTILL_MODEL = "oracle/first-entry-per-era";

const historyOf = (op: StoryOp): ReadonlyArray<StoryOp> =>
  op.kind === "RewriteNow"
    ? Array.map(
        Array.take(
          Array.flatMap(op.paragraphs, ({ sentences }) => sentences),
          1,
        ),
        (sentence) => ({ kind: "AddHistory" as const, sentences: [sentence] }),
      )
    : [];

const TRAILING_MARK = /([.!?…])$/u;

const withMarkers = (text: string, tokens: string) =>
  TRAILING_MARK.test(text) ? text.replace(TRAILING_MARK, `${tokens}$1`) : `${text}${tokens}`;

const keepingFixedText = (op: StoryOp, tokens: string): StoryOp =>
  op.kind === "RewriteNow" && tokens !== ""
    ? {
        ...op,
        paragraphs: Array.modify(op.paragraphs, 0, (paragraph) => ({
          sentences: Array.modify(paragraph.sentences, 0, (sentence) => ({
            ...sentence,
            text: withMarkers(sentence.text, tokens),
          })),
        })),
      }
    : op;

const fixedNowTokens = (ctx: StoryPassContext) =>
  pipe(
    Array.filter(fixedTextBlocks(ctx), ({ block }) => replacedByRewriteNow(block)),
    Array.flatMap(({ marked }) => Array.map(markerLabelsOf(marked), markerToken)),
    Array.join(""),
  );

const withHistory = (ctx: StoryPassContext, update: SubmitStoryUpdate): SubmitStoryUpdate => ({
  ...update,
  ops: [
    ...Array.map(update.ops, (op) => keepingFixedText(op, fixedNowTokens(ctx))),
    ...Array.flatMap(update.ops, historyOf),
  ],
});

export const longitudinalOracleResult = (fixture: WriterFixture): StoryWriterPassResult => {
  const { ctx } = fixture.built;

  return {
    outcome: Option.match(
      Option.map(oracleUpdate(fixture), (update) => withHistory(ctx, update)),
      {
        onNone: () => StoryWriterOutcome.NoChange({ reason: "nothing_new" }),
        onSome: (update) => {
          const checked = validateUpdate(ctx, update);
          const voiced = finalizeVoice({ ops: checked.ops, summary: update.summary });

          return StoryWriterOutcome.Submitted({
            ops: voiced.ops,
            drops: checked.drops,
            problems: checked.problems,
            summary: voiced.summary,
          });
        },
      },
    ),
    ctx,
    costUsd: 0,
    latencyMs: 0,
    steps: 1,
    toolCalls: 1,
    repaired: false,
    model: LONGITUDINAL_ORACLE_MODEL,
    promptVersion: STORY_WRITER_PROMPT_VERSION,
  };
};
