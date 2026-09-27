import type { ReasoningEffort } from "#ai";
import type { DocumentsFixture, DocumentsRunFixture } from "#evals/documents/types";
import { AiError } from "@effect/ai";
import { Array, Clock, Duration, Effect, Either, Option, Ref } from "effect";
import { generateObject } from "#ai";
import { withModelRetry } from "#ai/modelResilience";
import {
  createDocumentSummaryPrompt,
  DOCUMENT_SUMMARY_MAX_OUTPUT_TOKENS,
  DOCUMENT_SUMMARY_PROMPT_VERSION,
  DocumentSummarySchema,
} from "#assets/documentSummary.prompt";
import { evalCorpusConcurrency } from "#evals/corpus";
import { documentsArtifactTimestamp, writeDocumentsJson } from "#evals/documents/artifact";
import { documentsCorpusHash, readDocumentsFixtures } from "#evals/documents/fixtures";
import { documentsDeterministicChecks } from "#evals/documents/scoring";
import { memoryEvalLatency } from "#evals/memory/runs/latency";
import {
  MEMORY_EVAL_MALFORMED_OUTPUT_RETRY,
  MEMORY_EVAL_MODEL_RETRY,
} from "#evals/memory/runs/modelCallBudget";
import {
  combineMemoryEvalUsage,
  MEMORY_EVAL_ZERO_USAGE,
  memoryEvalModelUsage,
} from "#evals/memory/runs/usage";
import { makeEvalProgress } from "#evals/progress";

const SUMMARY_TIMEOUT = Duration.minutes(2);

const isMalformedOutput = (error: unknown) =>
  AiError.isAiError(error) && error._tag === "MalformedOutput";

interface SummariseFixtureOptions {
  readonly fixture: DocumentsFixture;
  readonly model: string;
  readonly reasoning: Option.Option<ReasoningEffort>;
}

const summariseFixture = Effect.fn("evals.documents.summarise")(function* ({
  fixture,
  model,
  reasoning,
}: SummariseFixtureOptions) {
  const attempts = yield* Ref.make(0);
  const malformed = yield* Ref.make(0);
  const startedAt = yield* Clock.currentTimeMillis;

  const outcome = yield* Ref.update(attempts, (count) => count + 1).pipe(
    Effect.zipRight(
      generateObject({
        model,
        prompt: createDocumentSummaryPrompt(fixture.input),
        schema: DocumentSummarySchema,
        maxOutputTokens: DOCUMENT_SUMMARY_MAX_OUTPUT_TOKENS,
        observability: {
          spanName: "documents_eval_summary",
          prompt: { name: "document-summary", version: DOCUMENT_SUMMARY_PROMPT_VERSION },
          properties: { feature: "documents_eval" },
        },
        ...Option.match(reasoning, {
          onNone: () => ({}),
          onSome: (reasoningEffort) => ({ reasoningEffort }),
        }),
      }),
    ),
    Effect.tapError((error) =>
      Effect.when(
        Ref.update(malformed, (count) => count + 1),
        () => isMalformedOutput(error),
      ),
    ),
    Effect.retry(MEMORY_EVAL_MALFORMED_OUTPUT_RETRY),
    withModelRetry({ timeout: SUMMARY_TIMEOUT, schedule: MEMORY_EVAL_MODEL_RETRY }),
    Effect.either,
  );
  const finishedAt = yield* Clock.currentTimeMillis;
  const attemptCount = yield* Ref.get(attempts);
  const malformedCount = yield* Ref.get(malformed);

  const base = {
    name: fixture.name,
    fixtureHash: fixture.hash,
    slice: fixture.gold.slice,
    mustMentionCount: fixture.gold.mustMention.length,
    shortMustMentionCount: fixture.gold.shortMustMention.length,
    mustNotClaimCount: fixture.gold.mustNotClaim.length,
    attempts: attemptCount,
    latencyMs: finishedAt - startedAt,
  };

  return Either.match(outcome, {
    onRight: (right) => ({
      ...base,
      status: "completed" as const,
      output: right.value,
      repairs: malformedCount,
      usage: memoryEvalModelUsage(right.usage, right.costUsd),
      error: null,
      checks: documentsDeterministicChecks(right.value, fixture),
    }),
    onLeft: (left) => ({
      ...base,
      status: isMalformedOutput(left) ? ("invalid" as const) : ("failed" as const),
      output: null,
      repairs: 0,
      usage: MEMORY_EVAL_ZERO_USAGE,
      error: String(left),
      checks: null,
    }),
  }) satisfies DocumentsRunFixture;
});

export interface RunDocumentsSummariesOptions {
  readonly directory: string;
  readonly model: string;
  readonly out: string;
  readonly reasoning: Option.Option<ReasoningEffort>;
}

export const runDocumentsSummaries = Effect.fn("evals.documents.run")(function* ({
  directory,
  model,
  out,
  reasoning,
}: RunDocumentsSummariesOptions) {
  const fixtures = yield* readDocumentsFixtures(directory);
  const concurrency = yield* evalCorpusConcurrency;
  const progress = yield* makeEvalProgress(`documents run ${model}`, fixtures.length);

  const results = yield* Effect.forEach(
    fixtures,
    (fixture) =>
      summariseFixture({ fixture, model, reasoning }).pipe(
        Effect.tap((result) => progress.step(`${fixture.name} ${result.status}`)),
      ),
    { concurrency },
  );
  const count = (status: DocumentsRunFixture["status"]) =>
    Array.filter(results, (result) => result.status === status).length;
  const completed = Array.filter(results, (result) => result.status === "completed");
  const artifact = {
    kind: "documents-summary-run" as const,
    createdAt: yield* documentsArtifactTimestamp,
    directory,
    corpusHash: documentsCorpusHash(fixtures),
    promptVersion: DOCUMENT_SUMMARY_PROMPT_VERSION,
    model,
    reasoning: Option.getOrNull(reasoning),
    maxOutputTokens: DOCUMENT_SUMMARY_MAX_OUTPUT_TOKENS,
    concurrency,
    fixtures: results,
    summary: {
      selected: fixtures.length,
      completed: completed.length,
      invalid: count("invalid"),
      failed: count("failed"),
      repairs: Array.reduce(results, 0, (total, result) => total + result.repairs),
      usage: combineMemoryEvalUsage(Array.map(results, (result) => result.usage)),
      latency: memoryEvalLatency(Array.map(completed, (result) => result.latencyMs)),
    },
  };

  yield* writeDocumentsJson(out, artifact);

  return { out, model, reasoning: artifact.reasoning, summary: artifact.summary };
});
