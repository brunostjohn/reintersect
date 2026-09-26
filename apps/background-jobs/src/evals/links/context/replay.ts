import type { ContextFixtureResult } from "#evals/links/context/corpus";
import type { ContextFixture } from "#evals/links/types";
import {
  ReferenceContextReasonSchema,
  ReferenceContextStatusSchema,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import {
  contextCorpusHash,
  contextOutcomeCompleted,
  LINK_CONTEXT_METRIC_VERSION,
  readContextFixtures,
  summarizeContextResults,
} from "#evals/links/context/corpus";
import { contextDecisionInput } from "#evals/links/context/fixtures";
import { scoreContextOutcome } from "#evals/links/context/scorers";
import { LINK_CONTEXT_NOT_GRADED } from "#evals/links/judge/semantic";
import { LinkEvalUsageSchema } from "#evals/links/runs/budget";
import {
  REFERENCE_CONTEXT_PROMPT_VERSION,
  ReferenceContextOutputSchema,
} from "#referenceContext/contextualisePrompt";
import {
  ReferenceContextGeneration,
  ReferenceContextGenerationError,
  ReferenceContextTimeoutError,
} from "#referenceContext/generate";
import { decideReferenceContext } from "#referenceContext/pipeline";

const StoredContextResultSchema = Schema.Struct({
  fixture: Schema.String,
  decidedBy: Schema.Literal("gate", "model"),
  status: ReferenceContextStatusSchema,
  reason: Schema.NullOr(ReferenceContextReasonSchema),
  line: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  wire: Schema.NullOr(ReferenceContextOutputSchema),
  latencyMs: Schema.NullOr(Schema.Number),
  usage: LinkEvalUsageSchema,
});

type StoredContextResult = typeof StoredContextResultSchema.Type;

const StoredContextRunSchema = Schema.Struct({
  identity: Schema.Struct({
    promptVersion: Schema.String,
    model: Schema.String,
    corpusHash: Schema.String,
    metricVersion: Schema.String,
    selectedFixtureNames: Schema.Array(Schema.String),
  }),
  fixtures: Schema.optional(Schema.Array(StoredContextResultSchema)),
  runs: Schema.optional(
    Schema.Array(
      Schema.Struct({ run: Schema.Number, fixtures: Schema.Array(StoredContextResultSchema) }),
    ),
  ),
});

const savedGeneration = (stored: StoredContextResult) =>
  ReferenceContextGeneration.make({
    generate: () =>
      Option.match(Option.fromNullable(stored.wire), {
        onNone: () =>
          stored.reason === "timeout"
            ? Effect.fail(new ReferenceContextTimeoutError())
            : Effect.fail(new ReferenceContextGenerationError()),
        onSome: (output) =>
          Effect.succeed({ costUsd: stored.usage.costUsd, model: stored.model ?? "", output }),
      }),
  });

interface ReplayContextResultOptions {
  readonly fixture: ContextFixture;
  readonly stored: StoredContextResult;
}

const replayContextResult = Effect.fn("evals.links.context.replayResult")(function* ({
  fixture,
  stored,
}: ReplayContextResultOptions) {
  const outcome = yield* decideReferenceContext(yield* contextDecisionInput(fixture)).pipe(
    Effect.provideService(ReferenceContextGeneration, savedGeneration(stored)),
  );

  return {
    result: {
      fixture: fixture.name,
      critical: fixture.expectation.critical,
      completed: contextOutcomeCompleted(outcome),
      decidedBy: outcome.decidedBy,
      status: outcome.status,
      reason: outcome.reason,
      line: outcome.line,
      quote: outcome.quote,
      quoteSource: outcome.quoteSource,
      memoryKey: outcome.memoryKey,
      model: stored.model,
      wire: outcome.wire,
      latencyMs: stored.latencyMs,
      usage: stored.usage,
      evaluation: scoreContextOutcome({ fixture, outcome }),
      judgement: LINK_CONTEXT_NOT_GRADED,
    } satisfies ContextFixtureResult,
    needsModel: outcome.decidedBy === "model" && stored.decidedBy === "gate",
    changed: outcome.status !== stored.status || outcome.line !== stored.line,
  };
});

interface ReplayStoredRunOptions {
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly run: number;
  readonly stored: ReadonlyArray<StoredContextResult>;
}

const replayStoredRun = Effect.fn("evals.links.context.replayRun")(function* ({
  fixtures,
  run,
  stored,
}: ReplayStoredRunOptions) {
  const replayed = yield* Effect.forEach(fixtures, (fixture) =>
    Effect.transposeOption(
      Option.map(
        Array.findFirst(stored, (entry) => entry.fixture === fixture.name),
        (entry) => replayContextResult({ fixture, stored: entry }),
      ),
    ),
  );
  const present = Array.getSomes(replayed);
  const results = Array.map(present, ({ result }) => result);

  return {
    run,
    summary: summarizeContextResults({ fixtures, results }),
    missingFromRun: Array.filterMap(fixtures, ({ name }) =>
      Option.liftPredicate(
        name,
        (fixture) => !Array.some(stored, (entry) => entry.fixture === fixture),
      ),
    ),
    needsModel: Array.filterMap(present, ({ needsModel, result }) =>
      needsModel ? Option.some(result.fixture) : Option.none(),
    ),
    changed: Array.filterMap(present, ({ changed, result }) =>
      changed ? Option.some(result.fixture) : Option.none(),
    ),
    fixtures: results,
  };
});

interface ReplayContextRunOptions {
  readonly directory: string;
  readonly runPath: string;
}

export const replayContextRun = Effect.fn("evals.links.context.replay")(function* ({
  directory,
  runPath,
}: ReplayContextRunOptions) {
  const saved = yield* readJsonFixture(runPath, StoredContextRunSchema);
  const corpus = yield* readContextFixtures(directory);

  const fixtures = Array.filter(corpus, ({ name }) =>
    Array.contains(saved.identity.selectedFixtureNames, name),
  );

  const storedRuns = [
    ...Array.map(Option.toArray(Option.fromNullable(saved.fixtures)), (stored) => ({
      run: 1,
      fixtures: stored,
    })),
    ...(saved.runs ?? []),
  ];
  const runs = yield* Effect.forEach(storedRuns, ({ fixtures: stored, run }) =>
    replayStoredRun({ fixtures, run, stored }),
  );
  const corpusHash = contextCorpusHash(fixtures);
  const known = Array.map(corpus, ({ name }) => name);

  return {
    mode: "context-replay" as const,
    runPath,
    directory,
    diagnostic: { modelCalls: 0 as const },
    identity: {
      saved: saved.identity,
      current: {
        promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
        corpusHash,
        metricVersion: LINK_CONTEXT_METRIC_VERSION,
      },
      promptVersionChanged: saved.identity.promptVersion !== REFERENCE_CONTEXT_PROMPT_VERSION,
      corpusChanged: saved.identity.corpusHash !== corpusHash,
      notInCorpus: Array.filter(
        saved.identity.selectedFixtureNames,
        (name) => !Array.contains(known, name),
      ),
    },
    runs,
  };
});
