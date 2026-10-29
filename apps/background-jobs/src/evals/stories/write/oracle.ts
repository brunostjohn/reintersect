import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StorySentence, SubmitStoryUpdate } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import { Array, Option, pipe, String } from "effect";
import { asSentence } from "#stories/write/evidence/excerpt";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import { StoryPass } from "#stories/write/types";
import { finalizeVoice, validateUpdate } from "#stories/write/validate/index";

export const ORACLE_WRITER_MODEL = "oracle/copy-newest-evidence";

const ORACLE_MAX_WORDS = 18;

const NEWEST_KEY = "e1";

const SENTENCE_BREAK = /(?<=[.!?…])\s+/u;

const TRAILING_MARKS = /[\s,;:.!?…]+$/u;

const firstSentence = (excerpt: string) =>
  pipe(
    Option.getOrElse(Array.head(excerpt.split(SENTENCE_BREAK)), () => excerpt),
    (sentence) =>
      Array.join(
        Array.take(Array.filter(sentence.split(/\s+/u), String.isNonEmpty), ORACLE_MAX_WORDS),
        " ",
      ),
    (words) => asSentence(words.replace(TRAILING_MARKS, "")),
  );

export const oracleUpdate = ({ built, pass }: WriterFixture) =>
  Option.map(
    Option.fromNullable(built.ctx.evidence.get(NEWEST_KEY)),
    (entry): SubmitStoryUpdate => {
      const sentence: StorySentence = { text: firstSentence(entry.excerpt), cite: [NEWEST_KEY] };

      return {
        ops: [
          StoryPass.$match(pass, {
            Audience: () => ({
              kind: "RewriteNow" as const,
              paragraphs: [{ sentences: [sentence] }],
              why: "The newest evidence changes where things stand.",
            }),
            Gate: () => ({ kind: "AddGatedNowSentence" as const, sentence }),
            Readers: () => ({ kind: "AddGatedNowSentence" as const, sentence }),
          }),
        ],
        summary: "Now reflects the newest evidence.",
      };
    },
  );

export const oracleWriterResult = (fixture: WriterFixture): StoryWriterPassResult => {
  const { ctx } = fixture.built;

  return {
    outcome: Option.match(oracleUpdate(fixture), {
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
    }),
    ctx,
    costUsd: 0,
    latencyMs: 0,
    steps: 1,
    toolCalls: 1,
    repaired: false,
    model: ORACLE_WRITER_MODEL,
    promptVersion: STORY_WRITER_PROMPT_VERSION,
  };
};
