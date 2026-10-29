import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { runInteractiveReplay } from "#evals/stories/interactive/replay";
import { scoreInteractive } from "#evals/stories/interactive/score";
import { ORACLE_INTERACTIVE_STAGES } from "#evals/stories/interactive/stages";

const REPLAY_TIMEOUT_MS = 120_000;

describe("interactive replay (oracle)", () => {
  it.effect(
    "writes /agent passages and steers without touching other blocks or private runs",
    () =>
      Effect.gen(function* () {
        const reports = yield* runInteractiveReplay({
          stages: ORACLE_INTERACTIVE_STAGES,
          corpus: generateStoriesCorpus({ seed: 1 }),
        });
        const metrics = scoreInteractive(reports);

        expect(metrics.applied).toBeGreaterThan(0);
        expect(metrics.privateApplied).toBeGreaterThan(0);
        expect(metrics.outsideUnchanged).toBe(1);
        expect(metrics.fixedUnchanged).toBe(1);
        expect(metrics.leaks).toBe(0);
        expect(metrics.infrastructureFailures).toBe(0);
        expect(Array.some(reports, ({ mode }) => mode === "cited")).toBe(true);
        expect(Array.some(reports, ({ mode }) => mode === "style")).toBe(true);
        expect(Array.some(reports, ({ mode }) => mode === "agent")).toBe(true);
      }),
    REPLAY_TIMEOUT_MS,
  );
});
