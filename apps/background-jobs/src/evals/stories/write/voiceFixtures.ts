import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { VoiceWriterCheck } from "#evals/stories/write/types";
import { Array, Effect, Option, Schema } from "effect";
import { writerFixtures } from "#evals/stories/write/fixtures";
import { creditChecks, meetingFixture, meetingTarget } from "#evals/stories/write/voiceCredits";
import { relabelCheck } from "#evals/stories/write/voiceRelabel";

export class StoriesVoiceFixtureError extends Schema.TaggedError<StoriesVoiceFixtureError>()(
  "StoriesVoiceFixtureError",
  { failures: Schema.Array(Schema.String), message: Schema.String },
) {}

export const voiceWriterChecks = (corpus: StoriesCorpus) =>
  Option.match(
    Option.flatMap(meetingTarget(corpus), (target) =>
      meetingFixture(writerFixtures(corpus), target),
    ),
    {
      onNone: (): ReadonlyArray<VoiceWriterCheck> => [
        {
          id: `${corpus.seed}:meeting`,
          passed: false,
          detail: "no audience writer fixture cites the guessed voice of a room meeting",
        },
      ],
      onSome: (found): ReadonlyArray<VoiceWriterCheck> => [
        ...creditChecks(found),
        relabelCheck({ corpus, found }),
      ],
    },
  );

export const voiceCheckLines = (checks: ReadonlyArray<VoiceWriterCheck>) => [
  `voice fixtures: ${Array.filter(checks, ({ passed }) => passed).length} of ${checks.length} passed`,
  ...Array.map(
    checks,
    ({ id, passed, detail }) => `  ${passed ? "ok  " : "FAIL"} ${id}: ${detail}`,
  ),
];

export const failOnVoiceChecks = (checks: ReadonlyArray<VoiceWriterCheck>) =>
  Array.match(
    Array.filter(checks, ({ passed }) => !passed),
    {
      onEmpty: () => Effect.void,
      onNonEmpty: (failed) =>
        Effect.fail(
          new StoriesVoiceFixtureError({
            failures: Array.map(failed, ({ id, detail }) => `${id}: ${detail}`),
            message: `${failed.length} voice writer fixture check(s) failed`,
          }),
        ),
    },
  );
