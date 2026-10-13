import type { ReasoningEffort } from "#ai";
import type { ProductionExtractRecord, ProductionWindow } from "#evals/memory/production/schemas";
import type { MemoryModelRoute } from "#memory/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Console, Effect, Either, HashSet, Option, Predicate } from "effect";
import { makeProductionSpendCap, productionPriorEstimate } from "#evals/memory/production/budget";
import { decodeProductionWire, readProductionCorpus } from "#evals/memory/production/corpus";
import { productionExtractSummary } from "#evals/memory/production/extractSummary";
import {
  ensureProductionIgnored,
  readProductionRecords,
  writeProductionJson,
} from "#evals/memory/production/files";
import { ProductionExtractRecordSchema } from "#evals/memory/production/schemas";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { makeEvalProgress } from "#evals/progress";
import { extractMemories } from "#memory/model";

export const PRODUCTION_SUMMARY_FILE = "summary";

export const PRODUCTION_STOP_FILE = "STOPPED";

const CHARS_PER_TOKEN = 4;

export const productionErrorTag = (error: unknown) =>
  Predicate.hasProperty(error, "_tag") && Predicate.isString(error._tag)
    ? error._tag
    : "UnknownError";

const productionRoute = (
  model: string,
  reasoning: ReasoningEffort | undefined,
): MemoryModelRoute =>
  reasoning === undefined
    ? { kind: "openrouter", model }
    : { kind: "openrouter", model, reasoningEffort: reasoning };

interface ExtractWindowOptions {
  readonly model: string;
  readonly reasoning: ReasoningEffort | undefined;
  readonly window: ProductionWindow;
}

const extractWindow = Effect.fn("evals.memory.production.extractWindow")(function* ({
  model,
  reasoning,
  window,
}: ExtractWindowOptions) {
  const outcome = yield* extractMemories({
    mode: window.modelInput.mode,
    modelInput: window.modelInput,
    route: productionRoute(model, reasoning),
  }).pipe(Effect.either);
  const writtenAt = new Date(yield* Clock.currentTimeMillis).toISOString();
  const base = { windowId: window.id, sourceKind: window.sourceKind, model, writtenAt };

  return Either.match(outcome, {
    onLeft: (error): ProductionExtractRecord => ({
      ...base,
      answeredModel: null,
      reasoning: reasoning ?? null,
      promptVersion: null,
      wire: null,
      decodeOk: false,
      memoryCount: 0,
      wireMemoryCount: 0,
      validationIssues: 0,
      usage: {
        inputTokens: null,
        outputTokens: null,
        reasoningTokens: null,
        cacheReadTokens: null,
        cacheWriteTokens: null,
        cacheReportingExclusive: null,
      },
      costUsd: null,
      durationMs: null,
      error: productionErrorTag(error),
    }),
    onRight: (result): ProductionExtractRecord => {
      const { decoded } = decodeProductionWire({ window, wire: result.wire });

      return {
        ...base,
        answeredModel: result.model,
        reasoning: result.reasoningEffort ?? null,
        promptVersion: result.promptVersion,
        wire: result.wire,
        decodeOk: !decoded.repairable,
        memoryCount: decoded.operations.length,
        wireMemoryCount: result.wire.memories.length,
        validationIssues: decoded.issues.length,
        usage: {
          inputTokens: result.usage.inputTokens ?? null,
          outputTokens: result.usage.outputTokens ?? null,
          reasoningTokens: result.usage.reasoningTokens ?? null,
          cacheReadTokens: result.usage.cacheReadInputTokens ?? null,
          cacheWriteTokens: result.usage.cacheCreationInputTokens ?? null,
          cacheReportingExclusive: result.usage.cacheReportingExclusive ?? null,
        },
        costUsd: result.costUsd ?? null,
        durationMs: result.durationMs,
        error: null,
      };
    },
  });
});

export interface ProductionExtractOptions {
  readonly capUsd: number;
  readonly concurrency: number | undefined;
  readonly corpusDir: string;
  readonly limit: number | undefined;
  readonly model: string;
  readonly reasoning: ReasoningEffort | undefined;
  readonly runDir: string;
}

export const runProductionExtract = Effect.fn("evals.memory.production.extract")(function* (
  options: ProductionExtractOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const runDir = yield* ensureProductionIgnored(options.runDir);
  const corpus = yield* readProductionCorpus(options);
  const windowIds = Array.map(corpus.windows, ({ id }) => id);
  const existing = yield* readProductionRecords({
    directory: runDir,
    schema: ProductionExtractRecordSchema,
    windowIds,
  });
  const done = HashSet.fromIterable(Array.map(existing, ({ windowId }) => windowId));
  const pending = Array.filter(corpus.windows, ({ id }) => !HashSet.has(done, id));
  const concurrency = options.concurrency ?? (yield* makeMemoryEvalModelCallBudget()).concurrency;
  const cap = yield* makeProductionSpendCap({
    capUsd: options.capUsd,
    spentUsd: Array.reduce(existing, 0, (total, record) => total + (record.costUsd ?? 0)),
    completed: existing.length,
  });

  yield* fileSystem.remove(path.join(runDir, `${PRODUCTION_STOP_FILE}.json`), { force: true });
  yield* Console.error(
    JSON.stringify({
      estimate: {
        model: options.model,
        reasoning: options.reasoning ?? "production default",
        windows: corpus.windows.length,
        alreadyWritten: existing.length,
        pending: pending.length,
        estimatedPromptTokens: Math.round(
          Array.reduce(pending, 0, (total, window) => total + window.estimatedPromptChars) /
            CHARS_PER_TOKEN,
        ),
        historicalCostUsdOfPending: Array.reduce(
          pending,
          0,
          (total, window) => total + window.originalCostUsd,
        ),
        capUsd: options.capUsd,
        concurrency,
      },
    }),
  );

  const progress = yield* makeEvalProgress("production-extract", pending.length);

  yield* Effect.forEach(
    pending,
    (window) =>
      cap
        .admit(
          productionPriorEstimate({
            capUsd: options.capUsd,
            concurrency,
            estimateUsd: window.originalCostUsd,
          }),
        )
        .pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (reservation) =>
                extractWindow({ model: options.model, reasoning: options.reasoning, window }).pipe(
                  Effect.tap((record) =>
                    writeProductionJson(path.join(runDir, `${window.id}.json`), record),
                  ),
                  Effect.tap((record) => cap.settle(reservation, record.costUsd)),
                  Effect.tap((record) =>
                    progress.step(`${window.id}${record.error === null ? "" : ` ${record.error}`}`),
                  ),
                ),
            }),
          ),
        ),
    { concurrency, discard: true },
  );

  const spend = yield* cap.current;

  yield* Option.match(spend.stopped, {
    onNone: () => Effect.void,
    onSome: (reason) =>
      writeProductionJson(path.join(runDir, `${PRODUCTION_STOP_FILE}.json`), {
        reason,
        spentUsd: spend.spentUsd,
        capUsd: spend.capUsd,
        completed: spend.completed,
      }),
  });

  const records = yield* readProductionRecords({
    directory: runDir,
    schema: ProductionExtractRecordSchema,
    windowIds,
  });
  const summary = {
    mode: "production-extract" as const,
    model: options.model,
    reasoning: options.reasoning ?? null,
    corpusHash: corpus.manifest.corpusHash,
    corpusWindows: corpus.windows.length,
    stopped: Option.getOrNull(spend.stopped),
    ...productionExtractSummary(records),
  };

  yield* writeProductionJson(path.join(runDir, `${PRODUCTION_SUMMARY_FILE}.json`), summary);

  return summary;
});
