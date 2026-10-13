import type { ProductionGateRecord, ProductionWindow } from "#evals/memory/production/schemas";
import { Path } from "@effect/platform";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, HashSet, Option, Schema } from "effect";
import { makeProductionSpendCap, productionPriorEstimate } from "#evals/memory/production/budget";
import { readProductionCorpus } from "#evals/memory/production/corpus";
import { productionErrorTag } from "#evals/memory/production/extract";
import {
  ensureProductionIgnored,
  readProductionRecords,
  writeProductionJson,
} from "#evals/memory/production/files";
import {
  compactProductionGateReport,
  productionGateReport,
} from "#evals/memory/production/gateReport";
import {
  ProductionExtractRecordSchema,
  ProductionGateRecordSchema,
} from "#evals/memory/production/schemas";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { makeEvalProgress } from "#evals/progress";
import { askMemoryGate } from "#memory/gate";
import {
  MEMORY_GATE_DEFAULT_MODEL,
  MEMORY_GATE_QUESTIONS_VERSION,
  memoryGateExtracts,
  memoryGateThreshold,
} from "#memory/gateQuestions";

const GATE_RECORDS_DIRECTORY = "gate";

const GATE_REPORT_FILE = "report.json";

const TOKENS_PER_MILLION = 1_000_000;

const CHARS_PER_TOKEN = 4;

export class ProductionGateConfigError extends Schema.TaggedError<ProductionGateConfigError>()(
  "ProductionGateConfigError",
  { message: Schema.String },
) {}

export interface ProductionGatePricing {
  readonly usdPerMillionInput: number;
  readonly usdPerMillionOutput: number;
}

const gateCostUsd = (pricing: ProductionGatePricing, usage: ProductionGateRecord["usage"]) =>
  usage.inputTokens === null
    ? null
    : (usage.inputTokens * pricing.usdPerMillionInput +
        (usage.outputTokens ?? 0) * pricing.usdPerMillionOutput) /
      TOKENS_PER_MILLION;

interface GateWindowOptions {
  readonly model: string;
  readonly window: ProductionWindow;
}

const gateWindow = Effect.fn("evals.memory.production.gateWindow")(function* ({
  model,
  window,
}: GateWindowOptions) {
  const outcome = yield* askMemoryGate({ modelInput: window.modelInput, model }).pipe(
    Effect.either,
  );
  const writtenAt = new Date(yield* Clock.currentTimeMillis).toISOString();
  const base = {
    windowId: window.id,
    sourceKind: window.sourceKind,
    model,
    questionsVersion: MEMORY_GATE_QUESTIONS_VERSION,
    writtenAt,
  };

  return Either.match(outcome, {
    onLeft: (error): ProductionGateRecord => ({
      ...base,
      probability: null,
      answers: null,
      usage: { inputTokens: null, outputTokens: null },
      durationMs: null,
      error: productionErrorTag(error),
    }),
    onRight: (result): ProductionGateRecord => ({
      ...base,
      probability: result.probability,
      answers: result.answers,
      usage: { inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens },
      durationMs: result.durationMs,
      error: null,
    }),
  });
});

export interface ProductionGateOptions {
  readonly capUsd: number;
  readonly concurrency: number | undefined;
  readonly corpusDir: string;
  readonly labelsDir: string;
  readonly limit: number | undefined;
  readonly model: string | undefined;
  readonly outDir: string;
  readonly pricing: ProductionGatePricing;
}

export const runProductionGate = Effect.fn("evals.memory.production.gate")(function* (
  options: ProductionGateOptions,
) {
  const path = yield* Path.Path;
  const typeSafe = yield* TypeSafe;

  if (!typeSafe.isConfigured) {
    return yield* new ProductionGateConfigError({
      message: "TypeSafe is not configured: run under infisical so TYPESAFE_API_KEY is present",
    });
  }

  const outDir = yield* ensureProductionIgnored(options.outDir);
  const recordsDir = path.join(outDir, GATE_RECORDS_DIRECTORY);
  const corpus = yield* readProductionCorpus(options);
  const windowIds = Array.map(corpus.windows, ({ id }) => id);
  const model = options.model ?? MEMORY_GATE_DEFAULT_MODEL;
  const existing = yield* readProductionRecords({
    directory: recordsDir,
    schema: ProductionGateRecordSchema,
    windowIds,
  });
  const done = HashSet.fromIterable(Array.map(existing, ({ windowId }) => windowId));
  const pending = Array.filter(corpus.windows, ({ id }) => !HashSet.has(done, id));
  const concurrency = options.concurrency ?? (yield* makeMemoryEvalModelCallBudget()).concurrency;
  const cap = yield* makeProductionSpendCap({
    capUsd: options.capUsd,
    spentUsd: Array.reduce(
      existing,
      0,
      (total, record) => total + (gateCostUsd(options.pricing, record.usage) ?? 0),
    ),
    completed: existing.length,
  });
  const progress = yield* makeEvalProgress("production-gate", pending.length);

  yield* progress.note(
    `${model} (questions ${MEMORY_GATE_QUESTIONS_VERSION}) on ${pending.length} of ${corpus.windows.length} windows, about ${Math.round(Array.reduce(pending, 0, (total, window) => total + window.estimatedPromptChars) / CHARS_PER_TOKEN)} input tokens`,
  );
  yield* Effect.forEach(
    pending,
    (window) =>
      cap
        .admit(
          productionPriorEstimate({
            capUsd: options.capUsd,
            concurrency,
            estimateUsd:
              gateCostUsd(options.pricing, {
                inputTokens: window.estimatedPromptChars / CHARS_PER_TOKEN,
                outputTokens: 0,
              }) ?? 0,
          }),
        )
        .pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (reservation) =>
                gateWindow({ model, window }).pipe(
                  Effect.tap((record) =>
                    writeProductionJson(path.join(recordsDir, `${window.id}.json`), record),
                  ),
                  Effect.tap((record) =>
                    cap.settle(reservation, gateCostUsd(options.pricing, record.usage)),
                  ),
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
  const gateRecords = yield* readProductionRecords({
    directory: recordsDir,
    schema: ProductionGateRecordSchema,
    windowIds,
  });
  const labelRecords = yield* readProductionRecords({
    directory: options.labelsDir,
    schema: ProductionExtractRecordSchema,
    windowIds,
  });
  const report = {
    mode: "production-gate" as const,
    model,
    questionsVersion: MEMORY_GATE_QUESTIONS_VERSION,
    corpusHash: corpus.manifest.corpusHash,
    labelModels: Array.dedupe(Array.map(labelRecords, (record) => record.model)),
    recordModels: Array.dedupe(Array.map(gateRecords, (record) => record.model)),
    recordQuestionsVersions: Array.dedupe(
      Array.map(gateRecords, (record) => record.questionsVersion),
    ),
    stopped: Option.getOrNull(spend.stopped),
    usage: {
      inputTokens: Array.reduce(
        gateRecords,
        0,
        (total, { usage }) => total + (usage.inputTokens ?? 0),
      ),
      outputTokens: Array.reduce(
        gateRecords,
        0,
        (total, { usage }) => total + (usage.outputTokens ?? 0),
      ),
      costUsd: spend.spentUsd,
    },
    ...productionGateReport({
      defaultThreshold: memoryGateThreshold,
      extracts: (probability, threshold) => memoryGateExtracts({ probability, threshold }),
      gateRecords,
      kinds: corpus.manifest.kinds,
      labelRecords,
      windows: corpus.windows,
    }),
  };

  yield* writeProductionJson(path.join(outDir, GATE_REPORT_FILE), report);

  return {
    ...compactProductionGateReport(report),
    mode: report.mode,
    model: report.model,
    questionsVersion: report.questionsVersion,
    corpusHash: report.corpusHash,
    labelModels: report.labelModels,
    recordModels: report.recordModels,
    recordQuestionsVersions: report.recordQuestionsVersions,
    stopped: report.stopped,
    usage: report.usage,
    reportFile: path.join(outDir, GATE_REPORT_FILE),
  };
});
