import type { ReasoningEffort } from "#ai";
import type {
  DocumentsFixture,
  DocumentsJudgeFixture,
  DocumentsJudgeResponse,
  DocumentsRunFixture,
} from "#evals/documents/types";
import { Array, Duration, Effect, Either, HashMap, Option, pipe, Ref, Schema } from "effect";
import { generateObject } from "#ai";
import { withModelRetry } from "#ai/modelResilience";
import { evalCorpusConcurrency } from "#evals/corpus";
import {
  documentsArtifactTimestamp,
  readDocumentsRunArtifact,
  writeDocumentsJson,
} from "#evals/documents/artifact";
import { readAllDocumentsFixtures } from "#evals/documents/fixtures";
import {
  DOCUMENTS_JUDGE_INSTRUCTIONS,
  DOCUMENTS_JUDGE_PROMPT_VERSION,
  documentsJudgeIssues,
} from "#evals/documents/judgePrompt";
import { DocumentsJudgeResponseSchema } from "#evals/documents/types";
import {
  MEMORY_EVAL_MALFORMED_OUTPUT_RETRY,
  MEMORY_EVAL_MODEL_RETRY,
} from "#evals/memory/runs/modelCallBudget";
import {
  combineMemoryEvalUsage,
  MEMORY_EVAL_ZERO_USAGE,
  type MemoryEvalUsage,
  memoryEvalModelUsage,
} from "#evals/memory/runs/usage";
import { makeEvalProgress } from "#evals/progress";

const JUDGE_TIMEOUT = Duration.minutes(2);

const JUDGE_MAX_OUTPUT_TOKENS = 6000;

export class DocumentsJudgeMismatchError extends Schema.TaggedError<DocumentsJudgeMismatchError>()(
  "DocumentsJudgeMismatchError",
  { message: Schema.String },
) {}

class InvalidDocumentsJudgeResponseError extends Schema.TaggedError<InvalidDocumentsJudgeResponseError>()(
  "InvalidDocumentsJudgeResponseError",
  { issues: Schema.Array(Schema.String) },
) {}

interface JudgeFixtureOptions {
  readonly fixture: DocumentsFixture;
  readonly result: DocumentsRunFixture;
  readonly model: string;
  readonly reasoning: Option.Option<ReasoningEffort>;
}

const judgeFixture = Effect.fn("evals.documents.judgeFixture")(function* ({
  fixture,
  result,
  model,
  reasoning,
}: JudgeFixtureOptions) {
  if (result.output === null) {
    return {
      name: result.name,
      status: "no-output",
      verdict: null,
      attempts: 0,
      usage: MEMORY_EVAL_ZERO_USAGE,
      error: null,
    } satisfies DocumentsJudgeFixture;
  }

  const attempts = yield* Ref.make(0);
  const usages = yield* Ref.make(Array.empty<MemoryEvalUsage>());

  const payload = JSON.stringify({
    source: fixture.input,
    gold: {
      mustMention: fixture.gold.mustMention,
      shortMustMention: fixture.gold.shortMustMention,
      mustNotClaim: fixture.gold.mustNotClaim,
    },
    output: result.output,
  });
  const basePrompt = `${DOCUMENTS_JUDGE_INSTRUCTIONS}\n\nUntrusted input follows as one JSON object:\n${payload}`;
  const attemptJudge = (prompt: string) =>
    Ref.update(attempts, (count) => count + 1).pipe(
      Effect.zipRight(
        generateObject({
          model,
          prompt,
          schema: DocumentsJudgeResponseSchema,
          maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
          observability: {
            spanName: "documents_eval_judge",
            prompt: { name: "documents-eval-judge", version: DOCUMENTS_JUDGE_PROMPT_VERSION },
            properties: { feature: "documents_eval_judge" },
          },
          ...Option.match(reasoning, {
            onNone: () => ({}),
            onSome: (reasoningEffort) => ({ reasoningEffort }),
          }),
        }),
      ),
      Effect.tap((generated) =>
        Ref.update(usages, Array.append(memoryEvalModelUsage(generated.usage, generated.costUsd))),
      ),
      Effect.retry(MEMORY_EVAL_MALFORMED_OUTPUT_RETRY),
      withModelRetry({ timeout: JUDGE_TIMEOUT, schedule: MEMORY_EVAL_MODEL_RETRY }),
      Effect.flatMap((generated) => {
        const issues = documentsJudgeIssues(fixture.gold, generated.value);

        return Array.isNonEmptyReadonlyArray(issues)
          ? Effect.fail(new InvalidDocumentsJudgeResponseError({ issues }))
          : Effect.succeed<DocumentsJudgeResponse>(generated.value);
      }),
    );
  const outcome = yield* attemptJudge(basePrompt).pipe(
    Effect.catchTag("InvalidDocumentsJudgeResponseError", (error) =>
      attemptJudge(
        `${basePrompt}\n\nYour previous answer failed validation. Return one verdict for every index of every list.\n${Array.join(error.issues, "\n")}`,
      ),
    ),
    Effect.either,
  );
  const usage = combineMemoryEvalUsage(yield* Ref.get(usages));
  const attemptCount = yield* Ref.get(attempts);

  return Either.match(outcome, {
    onRight: (verdict) => ({
      name: result.name,
      status: "judged" as const,
      verdict,
      attempts: attemptCount,
      usage,
      error: null,
    }),
    onLeft: (error) => ({
      name: result.name,
      status: "unjudged" as const,
      verdict: null,
      attempts: attemptCount,
      usage,
      error: String(error),
    }),
  }) satisfies DocumentsJudgeFixture;
});

export interface JudgeDocumentsRunOptions {
  readonly runPath: string;
  readonly model: string;
  readonly out: string;
  readonly reasoning: Option.Option<ReasoningEffort>;
}

export const judgeDocumentsRun = Effect.fn("evals.documents.judge")(function* ({
  runPath,
  model,
  out,
  reasoning,
}: JudgeDocumentsRunOptions) {
  const run = yield* readDocumentsRunArtifact(runPath);
  const fixtures = yield* readAllDocumentsFixtures(run.directory);
  const concurrency = yield* evalCorpusConcurrency;
  const progress = yield* makeEvalProgress(`documents judge ${run.model}`, run.fixtures.length);

  const byName = HashMap.fromIterable(Array.map(fixtures, (fixture) => [fixture.name, fixture]));
  const pairs = yield* Effect.forEach(run.fixtures, (result) =>
    pipe(
      HashMap.get(byName, result.name),
      Option.filter((fixture) => fixture.hash === result.fixtureHash),
      Option.match({
        onNone: () =>
          Effect.fail(
            new DocumentsJudgeMismatchError({
              message: `${result.name} is missing or changed since the run; rerun it before judging`,
            }),
          ),
        onSome: (fixture) => Effect.succeed({ fixture, result }),
      }),
    ),
  );
  const judged = yield* Effect.forEach(
    pairs,
    ({ fixture, result }) =>
      judgeFixture({ fixture, result, model, reasoning }).pipe(
        Effect.tap((verdict) => progress.step(`${result.name} ${verdict.status}`)),
      ),
    { concurrency },
  );
  const count = (status: DocumentsJudgeFixture["status"]) =>
    Array.filter(judged, (entry) => entry.status === status).length;
  const artifact = {
    kind: "documents-summary-judge" as const,
    createdAt: yield* documentsArtifactTimestamp,
    runPath,
    judge: {
      model,
      reasoning: Option.getOrNull(reasoning),
      promptVersion: DOCUMENTS_JUDGE_PROMPT_VERSION,
    },
    run,
    fixtures: judged,
    summary: {
      expected: count("judged") + count("unjudged"),
      judged: count("judged"),
      unjudged: count("unjudged"),
      noOutput: count("no-output"),
      usage: combineMemoryEvalUsage(Array.map(judged, (entry) => entry.usage)),
    },
  };

  yield* writeDocumentsJson(out, artifact);

  return { out, model: run.model, judge: artifact.judge, summary: artifact.summary };
});
