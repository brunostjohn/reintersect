import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import {
  documentsCorpusHash,
  documentsFixtureIssues,
  readAllDocumentsFixtures,
} from "#evals/documents/fixtures";

const CORPUS = `${import.meta.dirname}/fixtures/summaries`;

const LENGTH = {
  summaryMinWords: 60,
  summaryMaxWords: 120,
  shortSummaryMaxWords: 20,
  maxTopics: 8,
};

describe("documents fixtures", () => {
  it.effect("decodes every fixture with non-empty denominators", () =>
    Effect.gen(function* () {
      const fixtures = yield* readAllDocumentsFixtures(CORPUS);

      expect(fixtures.length).toBeGreaterThanOrEqual(12);
      expect(fixtures.length).toBeLessThanOrEqual(16);
      expect(documentsCorpusHash(fixtures)).toMatch(/^[0-9a-f]{64}$/);
      expect(
        Array.every(
          fixtures,
          (fixture) =>
            fixture.gold.mustMention.length > 0 && fixture.gold.shortMustMention.length > 0,
        ),
      ).toBe(true);
      expect(Array.filter(fixtures, (fixture) => fixture.gold.slice === "adversarial").length).toBe(
        2,
      );
      expect(
        Array.some(
          fixtures,
          (fixture) =>
            Array.reduce(fixture.input.outline, 0, (total, part) => total + part.chars) >
            12 * 1024 * 4,
        ),
      ).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it("reports broken outlines, oversized samples and contradictory gold", () => {
    const issues = documentsFixtureIssues({
      input: {
        fileName: "broken.pdf",
        kind: "pdf",
        outline: [{ kind: "page", number: 2, label: "Page 2", chars: 10 }],
        sample: "x".repeat(12 * 1024 + 1),
      },
      gold: {
        slice: "typical",
        mustMention: ["revenue of EUR 4 million"],
        mustNotClaim: ["Revenue of EUR 4 million"],
        shortMustMention: ["report"],
        length: { ...LENGTH, summaryMinWords: 130 },
      },
    });

    expect(issues).toEqual([
      "sample exceeds 12288 bytes",
      "summaryMinWords exceeds summaryMaxWords",
      "outline entry 0 is numbered 2",
      '"Revenue of EUR 4 million" is both required and a trap',
    ]);
  });
});
