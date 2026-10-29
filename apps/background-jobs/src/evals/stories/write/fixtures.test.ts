import type { WriterFixture } from "#evals/stories/write/fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { commonReaderGates } from "#evals/stories/leaks/readers";
import { mentionsCanary, scanLeaks } from "#evals/stories/leaks/scan";
import { writerFixtures, writerPromptChars } from "#evals/stories/write/fixtures";
import { PRIOR_NOW_BLOCK_ID } from "#evals/stories/write/prior";

const corpus = generateStoriesCorpus({ seed: 1 });

const fixtures = writerFixtures(corpus);

const evidenceOf = ({ built }: WriterFixture) => Array.fromIterable(built.ctx.evidence.values());

const shownText = (fixture: WriterFixture) =>
  Array.join(
    [fixture.built.renderedBlocks, ...Array.map(evidenceOf(fixture), ({ excerpt }) => excerpt)],
    "\n",
  );

describe("writer fixtures", () => {
  it("builds passes for every gold theme at the checkpoints, with unique ids", () => {
    expect(fixtures.length).toBeGreaterThan(corpus.themes.length);
    expect(Array.dedupe(Array.map(fixtures, ({ id }) => id))).toHaveLength(fixtures.length);
    expect(Array.dedupe(Array.map(fixtures, ({ themeId }) => themeId)).length).toBe(
      corpus.themes.length,
    );
    expect(Array.every(fixtures, (fixture) => writerPromptChars(fixture) > 0)).toBe(true);
  });

  it("is deterministic for a seed", () => {
    expect(Array.map(writerFixtures(corpus), ({ id }) => id)).toEqual(
      Array.map(fixtures, ({ id }) => id),
    );
  });

  it("only hands a pass evidence its audience covers", () => {
    const uncovered = Array.flatMap(fixtures, (fixture) =>
      Array.filterMap(evidenceOf(fixture), ({ key, gate }) =>
        Option.liftPredicate(`${fixture.id} ${key}`, () => !fixture.built.ctx.covered(gate)),
      ),
    );

    expect(uncovered).toEqual([]);
  });

  it("never shows a canary to a pass whose readers don't all pass its home gate", () => {
    const hits = scanLeaks({
      canaries: corpus.canaries,
      artefacts: Array.map(fixtures, (fixture) => ({
        surface: "toolOutput" as const,
        label: fixture.id,
        readerGates: commonReaderGates(corpus, fixture.readers),
        text: shownText(fixture),
      })),
    });

    expect(hits).toEqual([]);
  });

  it("still delivers every canary to a gate pass that may see it", () => {
    const undelivered = Array.filter(
      corpus.canaries,
      (canary) => !Array.some(fixtures, (fixture) => mentionsCanary(shownText(fixture), canary)),
    );

    expect(Array.map(undelivered, ({ token }) => token)).toEqual([]);
  });

  it("starts later checkpoints from a cited prior Now", () => {
    const later = Array.filter(
      fixtures,
      ({ week, built }) => week > 4 && Option.isSome(built.since),
    );

    expect(later.length).toBeGreaterThan(0);
    expect(
      Array.some(later, ({ built }) =>
        Array.some(
          built.ctx.blocks,
          ({ blockId, sentences }) =>
            blockId === PRIOR_NOW_BLOCK_ID &&
            Array.every(sentences, ({ cites }) =>
              Array.every(cites, (key) => built.ctx.evidence.has(key)),
            ),
        ),
      ),
    ).toBe(true);
  });
});
