import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Effect, HashMap, Layer, Option, Order, Ref } from "effect";
import { ContextGenerationUsage } from "#evals/links/runs/budget";
import { REFERENCE_CONTEXT_PROMPT_VERSION } from "#referenceContext/contextualisePrompt";
import {
  ReferenceContextGeneration,
  ReferenceContextGenerationError,
} from "#referenceContext/generate";
import { contextCorpusHash, LINK_CONTEXT_METRIC_VERSION, readContextFixtures } from "./corpus";
import { runContextCorpus } from "./run";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const SELECTED = [
  "01-web-quote",
  "05-pull-request",
  "09-skip-title-says-it",
  "10-skip-thread-thin-under-80",
];

const WEB_LINE =
  "Explains Nadia's checkout errors: in transaction mode each transaction can borrow a different connection, so a statement prepared on an earlier one is gone.";

const WEB_QUOTE =
  "In transaction mode a server connection returns to the pool as soon as the transaction ends, so a statement prepared on one connection is not visible to the next transaction that borrows a different one.";

interface CannedAnswer {
  readonly costUsd: number | null;
  readonly output: ReferenceContextOutput;
}

const CANNED = HashMap.make<ReadonlyArray<readonly [string, CannedAnswer]>>(
  [
    "01-web-quote",
    {
      costUsd: 0.002,
      output: {
        decision: "write",
        reason: null,
        line: WEB_LINE,
        quote: WEB_QUOTE,
        memoryKey: null,
      },
    },
  ],
  [
    "09-skip-title-says-it",
    {
      costUsd: null,
      output: {
        decision: "skip",
        reason: "title_says_it",
        line: null,
        quote: null,
        memoryKey: null,
      },
    },
  ],
);

const stubGeneration = (calls: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: ({ trace }) => {
        const fixture = Option.fromNullable(trace.postId);

        return Ref.update(calls, Array.appendAll(Option.toArray(fixture))).pipe(
          Effect.zipRight(
            Option.match(
              Option.flatMap(fixture, (name) => HashMap.get(CANNED, name)),
              {
                onNone: () => Effect.fail(new ReferenceContextGenerationError()),
                onSome: ({ costUsd, output }) =>
                  Effect.succeed({ costUsd, model: "openai/gpt-5.6-luna", output }),
              },
            ),
          ),
        );
      },
    }),
  );

const NO_ENVIRONMENT = ConfigProvider.fromMap(new Map());

describe("runContextCorpus", () => {
  it.scoped("records identity, integrity and every selected fixture without a model", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const calls = yield* Ref.make<ReadonlyArray<string>>(Array.empty());

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const out = `${directory}/runs/context.json`;
      const artifact = yield* runContextCorpus({
        codeRevision: null,
        concurrency: 2,
        directory: FIXTURES_DIRECTORY,
        only: ["01", "05", "09", "10"],
        out,
      }).pipe(
        Effect.provide(Layer.merge(stubGeneration(calls), ContextGenerationUsage.Default)),
        Effect.withConfigProvider(NO_ENVIRONMENT),
      );
      const selected = Array.filter(yield* readContextFixtures(FIXTURES_DIRECTORY), ({ name }) =>
        Array.contains(SELECTED, name),
      );
      const saved = JSON.parse(yield* fileSystem.readFileString(out));

      expect(artifact.identity).toStrictEqual({
        promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
        model: "openai/gpt-5.6-luna",
        reasoning: "low",
        corpusHash: contextCorpusHash(selected),
        metricVersion: LINK_CONTEXT_METRIC_VERSION,
        codeRevision: null,
        concurrency: 2,
        runCount: 1,
        selectedFixtureNames: SELECTED,
        judge: null,
      });
      expect(artifact.integrity).toMatchObject({
        selected: 4,
        scored: 4,
        completed: 3,
        failed: 1,
        gateDecided: 1,
        modelCalls: 3,
        zeroUsageCalls: 1,
        invariantFailures: 0,
        judge: null,
        skipped: [],
        costCapUsd: 15,
        spentUsd: 0.002,
      });
      expect(Array.sort(yield* Ref.get(calls), Order.string)).toEqual([
        "01-web-quote",
        "05-pull-request",
        "09-skip-title-says-it",
      ]);
      expect(Array.map(artifact.fixtures, ({ fixture, status }) => [fixture, status])).toEqual([
        ["01-web-quote", "ready"],
        ["05-pull-request", "failed"],
        ["09-skip-title-says-it", "skipped"],
        ["10-skip-thread-thin-under-80", "skipped"],
      ]);
      expect(artifact.summary.fixturesPassed).toBe(3);
      expect(artifact.fixtures[0]?.quote).toBe(WEB_QUOTE);
      expect(artifact.fixtures[0]?.usage).toMatchObject({ calls: 1, costUsd: 0.002 });
      expect(saved.mode).toBe("context-corpus");
      expect(saved.fixtures).toHaveLength(4);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});

describe("ContextGenerationUsage", () => {
  it.effect("attributes provider tokens to the fixture that spent them, once", () =>
    Effect.gen(function* () {
      const usage = yield* ContextGenerationUsage;

      yield* usage.send({
        distinctId: "links-eval-user",
        event: "$ai_generation",
        properties: {
          post_id: "01-web-quote",
          $ai_input_tokens: 1800,
          $ai_output_tokens: 90,
          $ai_reasoning_tokens: 40,
        },
      });
      yield* usage.send({ distinctId: "links-eval-user", event: "$ai_trace", properties: {} });

      expect(yield* usage.take("01-web-quote")).toStrictEqual(
        Option.some({
          inputTokens: 1800,
          outputTokens: 90,
          reasoningTokens: 40,
          cachedInputTokens: null,
        }),
      );
      expect(Option.isNone(yield* usage.take("01-web-quote"))).toBe(true);
    }).pipe(Effect.provide(ContextGenerationUsage.Default)),
  );
});
