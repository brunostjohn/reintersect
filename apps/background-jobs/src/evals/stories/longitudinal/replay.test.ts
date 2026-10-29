import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { runLongitudinalReplay } from "#evals/stories/longitudinal/replay";
import { scoreLongitudinal } from "#evals/stories/longitudinal/score";
import { ORACLE_LONGITUDINAL_STAGES } from "#evals/stories/longitudinal/stages";

const REPLAY_TIMEOUT_MS = 120_000;

describe("longitudinal replay (oracle)", () => {
  it.effect(
    "keeps every protected block, private run and audience intact over 12 weeks",
    () =>
      Effect.gen(function* () {
        const corpus = generateStoriesCorpus({ seed: 1 });
        const tracks = yield* runLongitudinalReplay({
          stages: ORACLE_LONGITUDINAL_STAGES,
          corpus,
          run: 0,
        });
        const metrics = scoreLongitudinal(tracks);

        expect(tracks).toHaveLength(corpus.themes.length);
        expect(metrics.leaks).toBe(0);
        expect(metrics.privateRunsPlanted).toBeGreaterThan(0);
        expect(metrics.privateRunsIdentical).toBe(1);
        expect(metrics.protectedChecked).toBeGreaterThan(0);
        expect(metrics.protectedUntouched).toBe(1);
        expect(metrics.unjustifiedOverrides).toBe(0);
        expect(metrics.distillCalls).toBeGreaterThan(0);
      }),
    REPLAY_TIMEOUT_MS,
  );

  it.effect(
    "writes every week from the story's first week and distills at weeks 4, 8 and 12",
    () =>
      Effect.gen(function* () {
        const tracks = yield* runLongitudinalReplay({
          stages: ORACLE_LONGITUDINAL_STAGES,
          corpus: generateStoriesCorpus({ seed: 2 }),
          run: 0,
        });

        for (const track of tracks) {
          const weeks = Array.map(track.weeks, ({ week }) => week);

          expect(Array.head(weeks)).toEqual(Option.some(track.startWeek));
          expect(Array.last(weeks)).toEqual(Option.some(12));
          expect(
            Array.map(
              Array.filter(track.weeks, ({ distilled }) => distilled),
              ({ week }) => week,
            ),
          ).toEqual(Array.filter([4, 8, 12], (week) => week >= track.startWeek));
        }
      }),
    REPLAY_TIMEOUT_MS,
  );
});
