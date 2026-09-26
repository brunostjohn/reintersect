import type { ContextFixture } from "#evals/links/types";
import type { LinkContextJudgeVerdict } from "./schemas";
import type { JudgedContextFixture, LinkContextJudgement } from "./semantic";
import { fileURLToPath } from "node:url";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Cause, ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { OpenRouterLive } from "#ai";
import { readContextFixtures } from "#evals/links/context/corpus";
import { LINK_EVAL_NO_USAGE } from "#evals/links/runs/budget";
import { LinkContextJudgeError } from "./schemas";
import {
  judgeContextLine,
  LinkContextJudge,
  linkContextJudgeScore,
  summarizeContextJudge,
} from "./semantic";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const verdict = (
  grounding: LinkContextJudgeVerdict["grounding"],
  relevance: LinkContextJudgeVerdict["relevance"],
  plainness: LinkContextJudgeVerdict["plainness"] = "plain",
): LinkContextJudgeVerdict => ({ grounding, relevance, plainness, reason: "stub" });

const scored = (judged: LinkContextJudgeVerdict): LinkContextJudgement => ({
  status: "scored",
  verdict: judged,
  score: linkContextJudgeScore(judged),
  usage: { ...LINK_EVAL_NO_USAGE, calls: 1, costUsd: 0.01 },
});

const NOT_JUDGED: LinkContextJudgement = {
  status: "notJudged",
  reason: "no line was produced",
  usage: LINK_EVAL_NO_USAGE,
};

const fixtureNamed = (fixtures: ReadonlyArray<ContextFixture>, name: string) =>
  Option.getOrThrow(Array.findFirst(fixtures, (fixture) => fixture.name === name));

describe("linkContextJudgeScore", () => {
  it("gives full credit only to a grounded and relevant line", () => {
    expect(linkContextJudgeScore(verdict("grounded", "relevant"))).toBe(1);
    expect(linkContextJudgeScore(verdict("partly", "relevant"))).toBe(0.5);
    expect(linkContextJudgeScore(verdict("grounded", "descriptive"))).toBe(0.5);
    expect(linkContextJudgeScore(verdict("partly", "descriptive"))).toBe(0);
    expect(linkContextJudgeScore(verdict("ungrounded", "relevant"))).toBe(0);
    expect(linkContextJudgeScore(verdict("grounded", "off"))).toBe(0);
  });
});

describe("summarizeContextJudge", () => {
  it.effect("keeps recall over write-expected fixtures and precision over produced lines", () =>
    readContextFixtures(FIXTURES_DIRECTORY).pipe(
      Effect.tap((fixtures) => {
        const entry = (
          name: string,
          line: string | null,
          judgement: LinkContextJudgement,
        ): JudgedContextFixture => ({
          fixture: fixtureNamed(fixtures, name),
          completed: true,
          line,
          judgement,
        });
        const summary = summarizeContextJudge([
          entry("01-web-quote", "line", scored(verdict("grounded", "relevant"))),
          entry("02-granola-quote", "line", scored(verdict("partly", "relevant", "jargon"))),
          entry("03-memory-cited-decision", null, NOT_JUDGED),
          entry("04-linear-issue", "line", {
            status: "judgeFailed",
            error: "timeout",
            usage: LINK_EVAL_NO_USAGE,
          }),
          entry("12-skip-page-unrelated", "line", scored(verdict("grounded", "relevant"))),
          entry("13-skip-nothing-to-add", null, NOT_JUDGED),
        ]);

        expect(summary.writeExpected).toBe(4);
        expect(summary.producedLines).toBe(4);
        expect(summary.recall).toBe(1.5 / 4);
        expect(summary.precision).toBe(1.5 / 4);
        expect(summary.f1).toBeCloseTo(1.5 / 4);
        expect(summary.plainRate).toBe(2 / 3);
        expect(summary.integrity).toStrictEqual({
          completed: 6,
          failed: 0,
          judged: 3,
          judgeFailures: 1,
          notJudged: 2,
        });
        expect(summary.usage.calls).toBe(3);
        expect(summary.usage.costUsd).toBeCloseTo(0.03);
      }),
      Effect.provide(BunContext.layer),
    ),
  );

  it("reports zero rather than dividing by an empty denominator", () => {
    expect(summarizeContextJudge([])).toMatchObject({
      recall: 0,
      precision: 0,
      f1: 0,
      plainRate: 0,
    });
  });
});

describe("judgeContextLine", () => {
  const stubJudge = (answer: Effect.Effect<LinkContextJudgeVerdict, LinkContextJudgeError>) =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      return {
        calls,
        layer: Layer.succeed(
          LinkContextJudge,
          LinkContextJudge.make({
            model: "anthropic/claude-sonnet-5",
            reasoningEffort: "none",
            judge: () =>
              Ref.update(calls, (count) => count + 1).pipe(
                Effect.zipRight(answer),
                Effect.map((judged) => ({
                  verdict: judged,
                  usage: { ...LINK_EVAL_NO_USAGE, calls: 1, costUsd: 0.004 },
                })),
              ),
          }),
        ),
      };
    });

  it.effect("scores a produced line, skips a missing one and records a judge failure", () =>
    Effect.gen(function* () {
      const fixtures = yield* readContextFixtures(FIXTURES_DIRECTORY);
      const fixture = fixtureNamed(fixtures, "05-pull-request");
      const working = yield* stubJudge(Effect.succeed(verdict("grounded", "descriptive")));
      const failing = yield* stubJudge(Effect.fail(new LinkContextJudgeError({ message: "boom" })));

      const judged = yield* judgeContextLine({ fixture, line: "A line.", quote: null }).pipe(
        Effect.provide(working.layer),
      );
      const missing = yield* judgeContextLine({ fixture, line: null, quote: null }).pipe(
        Effect.provide(working.layer),
      );
      const failed = yield* judgeContextLine({ fixture, line: "A line.", quote: null }).pipe(
        Effect.provide(failing.layer),
      );

      expect(judged).toMatchObject({ status: "scored", score: 0.5 });
      expect(missing.status).toBe("notJudged");
      expect(failed).toMatchObject({ status: "judgeFailed", error: "boom" });
      expect(yield* Ref.get(working.calls)).toBe(1);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  const judgeLayerExit = (entries: ReadonlyArray<readonly [string, string]>) =>
    Effect.exit(
      Effect.provide(
        LinkContextJudge,
        LinkContextJudge.Default.pipe(
          Layer.provide(Layer.merge(OpenRouterLive, AiObservabilityDisabled)),
        ),
      ).pipe(
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["AI_KEY", "not-a-real-key"], ...entries])),
        ),
      ),
    );

  const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
    Exit.match(exit, { onFailure: Cause.pretty, onSuccess: () => "" });

  it.effect("refuses to start without a judge model or with the generation model", () =>
    Effect.gen(function* () {
      const unset = yield* judgeLayerExit([]);
      const same = yield* judgeLayerExit([["AI_LINK_CONTEXT_JUDGE_MODEL", "openai/gpt-5.6-luna"]]);
      const pinned = yield* judgeLayerExit([
        ["AI_LINK_CONTEXT_JUDGE_MODEL", "anthropic/claude-sonnet-5"],
      ]);

      expect(failureOf(unset)).toContain("AI_LINK_CONTEXT_JUDGE_MODEL is unset");
      expect(failureOf(same)).toContain("is the generation model");
      expect(Exit.map(pinned, ({ model }) => model)).toStrictEqual(
        Exit.succeed("anthropic/claude-sonnet-5"),
      );
    }),
  );
});
