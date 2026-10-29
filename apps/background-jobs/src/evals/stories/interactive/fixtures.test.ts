import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { INTERACTIVE_INSTRUCTIONS, interactiveFixtures } from "#evals/stories/interactive/fixtures";
import { INTERACTIVE_KINDS } from "#evals/stories/interactive/types";

const corpus = generateStoriesCorpus({ seed: 1 });

describe("interactive fixtures", () => {
  const fixtures = interactiveFixtures(corpus);

  it("asks four requests of every gold theme with unique ids", () => {
    expect(fixtures).toHaveLength(corpus.themes.length * 4);
    expect(Array.dedupe(Array.map(fixtures, ({ id }) => id))).toHaveLength(fixtures.length);
  });

  it("covers /agent and both steer modes, with and without a private run", () => {
    for (const kind of INTERACTIVE_KINDS) {
      const ofKind = Array.filter(fixtures, (fixture) => fixture.kind === kind);

      expect(Array.some(ofKind, ({ privateRun }) => privateRun)).toBe(true);
      expect(Array.some(ofKind, ({ privateRun }) => !privateRun)).toBe(true);
      expect(
        Array.every(ofKind, ({ instruction }) => instruction === INTERACTIVE_INSTRUCTIONS[kind]),
      ).toBe(true);
    }
  });
});
