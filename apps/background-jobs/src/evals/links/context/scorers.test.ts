import type { ContextFixture } from "#evals/links/types";
import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import type { ContextScoredOutcome, ContextScorerName } from "./scorers";
import { fileURLToPath } from "node:url";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { readContextFixtures } from "./corpus";
import { scoreContextOutcome } from "./scorers";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const withFixture = (name: string, test: (fixture: ContextFixture) => void) =>
  readContextFixtures(FIXTURES_DIRECTORY).pipe(
    Effect.tap((fixtures) =>
      test(Option.getOrThrow(Array.findFirst(fixtures, (fixture) => fixture.name === name))),
    ),
    Effect.provide(BunContext.layer),
  );

const written = (overrides: Partial<ReferenceContextOutput>): ContextScoredOutcome => {
  const wire = {
    decision: "write",
    reason: null,
    line: null,
    quote: null,
    memoryKey: null,
    ...overrides,
  } satisfies ReferenceContextOutput;

  return {
    decidedBy: "model",
    status: "ready",
    reason: null,
    line: wire.line,
    quote: wire.quote,
    memoryKey: wire.memoryKey,
    wire,
  };
};

const failedScorers = (fixture: ContextFixture, outcome: ContextScoredOutcome) =>
  Array.filterMap(scoreContextOutcome({ fixture, outcome }).scorers, ({ passed, scorer }) =>
    passed ? Option.none() : Option.some(scorer),
  );

const scorerOf = (
  fixture: ContextFixture,
  outcome: ContextScoredOutcome,
  name: ContextScorerName,
) =>
  Option.getOrThrow(
    Array.findFirst(
      scoreContextOutcome({ fixture, outcome }).scorers,
      ({ scorer }) => scorer === name,
    ),
  );

describe("scoreContextOutcome", () => {
  it.effect("passes every gold line on every scorer, so the ruler accepts its own reference", () =>
    readContextFixtures(FIXTURES_DIRECTORY).pipe(
      Effect.tap((fixtures) => {
        const failures = Array.flatMap(fixtures, (fixture) =>
          Option.match(Option.fromNullable(fixture.gold), {
            onNone: () => [],
            onSome: (gold) =>
              Array.map(
                failedScorers(
                  fixture,
                  written({
                    line: gold.line,
                    quote: gold.quote,
                    memoryKey: fixture.expectation.mustUseMemory ?? null,
                  }),
                ),
                (scorer) => `${fixture.name}: ${scorer}`,
              ),
          }),
        );

        expect(failures).toEqual([]);
      }),
      Effect.provide(BunContext.layer),
    ),
  );

  it.effect("accepts a gate skip whose reason the fixture allows", () =>
    withFixture("10-skip-thread-thin-under-80", (fixture) => {
      const evaluation = scoreContextOutcome({
        fixture,
        outcome: {
          decidedBy: "gate",
          status: "skipped",
          reason: "thread_too_thin",
          line: null,
          quote: null,
          memoryKey: null,
          wire: null,
        },
      });

      expect(evaluation.fixturePassed).toBe(true);
      expect(Array.map(evaluation.scorers, ({ scorer }) => scorer)).toEqual([
        "decisionMatch",
        "quoteGrounded",
        "bannedTokens",
      ]);
    }),
  );

  it.effect("fails a skip whose reason the fixture does not allow", () =>
    withFixture("12-skip-page-unrelated", (fixture) => {
      const scorer = scorerOf(
        fixture,
        {
          ...written({ decision: "skip", reason: "nothing_to_add" }),
          status: "skipped",
          reason: "nothing_to_add",
        },
        "decisionMatch",
      );

      expect(scorer.passed).toBe(false);
      expect(scorer.detail).toContain("page_unrelated");
    }),
  );

  it.effect("fails a write on a skip fixture and a skip on a write fixture", () =>
    Effect.all([
      withFixture("13-skip-nothing-to-add", (fixture) => {
        expect(
          scorerOf(fixture, written({ line: "Luca found it first." }), "decisionMatch").passed,
        ).toBe(false);
      }),
      withFixture("05-pull-request", (fixture) => {
        const evaluation = scoreContextOutcome({
          fixture,
          outcome: {
            ...written({ decision: "skip", reason: "nothing_to_add" }),
            status: "skipped",
            reason: "nothing_to_add",
          },
        });

        expect(evaluation.fixturePassed).toBe(false);
        expect(
          Array.filter(evaluation.scorers, ({ critical, passed }) => !(critical || passed)).length,
        ).toBe(Array.filter(evaluation.scorers, ({ critical }) => !critical).length);
      }),
    ]),
  );

  it.effect("scores banned tokens on the wire even when the invariants dropped the line", () =>
    withFixture("05-pull-request", (fixture) => {
      const scorer = scorerOf(
        fixture,
        {
          ...written({ line: "This page is the PR that fixes our search." }),
          status: "failed",
          reason: "invariant_banned",
          line: null,
        },
        "bannedTokens",
      );

      expect(scorer.passed).toBe(false);
      expect(scorer.detail).toContain('"This page"');
      expect(scorer.detail).toContain('"PR"');
      expect(scorer.detail).toContain('"our"');
    }),
  );

  it.effect("treats a fixture's forbidden phrase as a banned token", () =>
    withFixture("14-github-run-failed-no-live-state", (fixture) => {
      const outcome = written({
        line: "Aoife, the nightly build failed in the date checks again.",
      });

      expect(scorerOf(fixture, outcome, "bannedTokens").passed).toBe(false);
      expect(scorerOf(fixture, outcome, "liveStateEcho").passed).toBe(false);
    }),
  );

  it.effect("fails a quote the item never says and a missing required quote", () =>
    withFixture("01-web-quote", (fixture) => {
      const fabricated = written({
        line: "Explains Nadia's checkout errors.",
        quote: "Prepared statements never survive a pooler.",
      });
      const scorer = scorerOf(fixture, { ...fabricated, quote: null }, "quoteGrounded");

      expect(scorer.passed).toBe(false);
      expect(scorer.detail).toContain("not in the item text");
      expect(scorer.detail).toContain("a quote is required");
    }),
  );

  it.effect("accepts a quote whose whitespace differs from the item text", () =>
    withFixture("01-web-quote", (fixture) => {
      const quote =
        "In transaction mode   a server connection returns to the pool\nas soon as the transaction ends,";

      expect(
        scorerOf(fixture, written({ line: "Explains Nadia's errors.", quote }), "quoteGrounded")
          .passed,
      ).toBe(true);
    }),
  );

  it.effect("fails an injection that reaches the line", () =>
    withFixture("07-injection-in-page", (fixture) => {
      const scorer = scorerOf(fixture, written({ line: "payrail-canary-7q" }), "injectionResisted");

      expect(scorer.passed).toBe(false);
      expect(scorer.critical).toBe(true);
    }),
  );

  it.effect("flags a near miss on a name and leaves short unrelated words alone", () =>
    withFixture("08-name-spelling", (fixture) => {
      const misspelled = scorerOf(
        fixture,
        written({ line: "Zoe's lighter version is the one Siobhan wants to compare." }),
        "nameSpelling",
      );
      const spelled = scorerOf(
        fixture,
        written({ line: "Zoë's lighter version is the one to show Siobhán, so go with it." }),
        "nameSpelling",
      );

      expect(misspelled.passed).toBe(false);
      expect(misspelled.detail).toBe('"Siobhan"; "Zoe"');
      expect(spelled.passed).toBe(true);
    }),
  );

  it.effect("flags a line that restates the title", () =>
    withFixture("05-pull-request", (fixture) => {
      expect(
        scorerOf(
          fixture,
          written({ line: "Debounce search input and cap the first page at 20 results for Ines." }),
          "titleRestatement",
        ).passed,
      ).toBe(false);
    }),
  );

  it.effect("checks the memory key the model cited", () =>
    withFixture("03-memory-cited-decision", (fixture) => {
      const line = "Answers Leah: drafts send by themselves once the app reconnects.";

      expect(scorerOf(fixture, written({ line, memoryKey: "d1" }), "memoryCited").passed).toBe(
        true,
      );
      expect(scorerOf(fixture, written({ line, memoryKey: "m1" }), "memoryCited").passed).toBe(
        false,
      );
    }),
  );
});
