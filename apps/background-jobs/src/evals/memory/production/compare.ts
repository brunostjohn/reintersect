import type {
  ProductionExtractRecord,
  ProductionJudgeRecord,
  ProductionWindow,
} from "#evals/memory/production/schemas";
import { Path } from "@effect/platform";
import { Array, Clock, Config, Effect, Either, HashSet, Option, Record, Schema } from "effect";
import { producedMemoryViews } from "#evals/memory/extraction/assertionSupport";
import { scoreMemoryJudge } from "#evals/memory/judge/gold";
import { matchMemoryExtraction, memoryJudgeFailureDetails } from "#evals/memory/judge/semantic";
import {
  allMissingScore,
  productionAgreement,
  productionConfusion,
  referenceGold,
} from "#evals/memory/production/agreement";
import { makeProductionSpendCap, productionPriorEstimate } from "#evals/memory/production/budget";
import { decodeProductionWire, readProductionCorpus } from "#evals/memory/production/corpus";
import { productionErrorTag } from "#evals/memory/production/extract";
import { summarizeProductionExtract } from "#evals/memory/production/extractSummary";
import {
  ensureProductionIgnored,
  readProductionRecords,
  writeProductionJson,
} from "#evals/memory/production/files";
import {
  ProductionExtractRecordSchema,
  ProductionJudgeRecordSchema,
} from "#evals/memory/production/schemas";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";
import { makeEvalProgress } from "#evals/progress";

const JUDGE_RECORDS_DIRECTORY = "judge";

const COMPARE_REPORT_FILE = "report.json";

const JUDGE_PRIOR_ESTIMATE_USD = 0.05;

export class ProductionCompareConfigError extends Schema.TaggedError<ProductionCompareConfigError>()(
  "ProductionCompareConfigError",
  { message: Schema.String },
) {}

const judgeConfig = Effect.all({
  model: Config.option(Config.string("AI_MEMORY_JUDGE_MODEL")),
  reasoning: Config.option(Config.string("AI_MEMORY_JUDGE_REASONING")),
});

interface ComparePair {
  readonly window: ProductionWindow;
  readonly reference: ProductionExtractRecord;
  readonly candidate: ProductionExtractRecord;
}

const decodedOf = (window: ProductionWindow, record: ProductionExtractRecord) =>
  Option.map(Option.fromNullable(record.wire), (wire) => decodeProductionWire({ window, wire }));

const judgePair = Effect.fn("evals.memory.production.judgePair")(function* ({
  window,
  reference,
  candidate,
}: ComparePair) {
  const writtenAt = new Date(yield* Clock.currentTimeMillis).toISOString();
  const base = {
    windowId: window.id,
    sourceKind: window.sourceKind,
    referenceCount: reference.memoryCount,
    candidateCount: candidate.memoryCount,
    writtenAt,
  };
  const referenceDecoded = decodedOf(window, reference);
  const candidateDecoded = decodedOf(window, candidate);

  if (candidate.memoryCount === 0 || Option.isNone(candidateDecoded)) {
    return {
      ...base,
      judged: false,
      model: null,
      reasoning: null,
      promptVersion: null,
      verdicts: null,
      score: allMissingScore(reference.memoryCount),
      usage: MEMORY_EVAL_ZERO_USAGE,
      error: null,
    } satisfies ProductionJudgeRecord;
  }

  const { source } = candidateDecoded.value;
  const gold = Option.match(referenceDecoded, {
    onNone: () => ({ memories: [], relations: [] }),
    onSome: ({ decoded }) => referenceGold({ decoded, source }),
  });
  const produced = producedMemoryViews({ source, decoded: candidateDecoded.value.decoded });
  const outcome = yield* matchMemoryExtraction({ fixture: { source, gold }, produced }).pipe(
    Effect.either,
  );

  return Either.match(outcome, {
    onLeft: (error): ProductionJudgeRecord => ({
      ...base,
      judged: true,
      model: null,
      reasoning: null,
      promptVersion: null,
      verdicts: null,
      score: null,
      usage: memoryJudgeFailureDetails(error).usage,
      error: productionErrorTag(error),
    }),
    onRight: (judged): ProductionJudgeRecord => {
      const score = scoreMemoryJudge({
        gold,
        producedCount: produced.length,
        matches: judged.verdicts.matches,
        extras: judged.verdicts.extras,
      });

      return {
        ...base,
        judged: true,
        model: judged.model,
        reasoning: judged.reasoningEffort,
        promptVersion: judged.promptVersion,
        verdicts: judged.verdicts,
        score: {
          requiredGold: score.requiredGold,
          producedCount: score.producedCount,
          equivalent: score.equivalent,
          partial: score.partial,
          missing: score.missing,
          matchedProduced: score.matchedProduced,
          acceptableExtras: score.acceptableExtras,
          noiseExtras: score.noiseExtras,
          wrongExtras: score.wrongExtras,
        },
        usage: judged.usage,
        error: null,
      };
    },
  });
});

const runTotals = (records: ReadonlyArray<ProductionExtractRecord>) => {
  const summary = summarizeProductionExtract(records);

  return {
    models: summary.models,
    completed: summary.completed,
    failed: summary.failed,
    costUsd: summary.costUsd,
    costPerWindowUsd: summary.costPerWindowUsd,
    promptTokens: summary.tokens.prompt.total,
    outputTokens: summary.tokens.output.total,
    cacheHitRate: summary.cacheHitRate,
    emptyRate: summary.emptyRate,
  };
};

const comparisonSection = (
  pairs: ReadonlyArray<ComparePair>,
  judgeRecords: ReadonlyArray<ProductionJudgeRecord>,
) => ({
  confusion: productionConfusion(
    Array.map(pairs, ({ reference, candidate }) => ({
      referenceCount: reference.memoryCount,
      candidateCount: candidate.memoryCount,
    })),
  ),
  agreement: productionAgreement(judgeRecords),
  reference: runTotals(Array.map(pairs, ({ reference }) => reference)),
  candidate: runTotals(Array.map(pairs, ({ candidate }) => candidate)),
});

export interface ProductionCompareOptions {
  readonly candidateDir: string;
  readonly capUsd: number;
  readonly corpusDir: string;
  readonly limit: number | undefined;
  readonly outDir: string;
  readonly referenceDir: string;
}

export const runProductionCompare = Effect.fn("evals.memory.production.compare")(function* (
  options: ProductionCompareOptions,
) {
  const path = yield* Path.Path;

  const outDir = yield* ensureProductionIgnored(options.outDir);
  const recordsDir = path.join(outDir, JUDGE_RECORDS_DIRECTORY);
  const corpus = yield* readProductionCorpus(options);
  const windowIds = Array.map(corpus.windows, ({ id }) => id);
  const [references, candidates] = yield* Effect.all([
    readProductionRecords({
      directory: options.referenceDir,
      schema: ProductionExtractRecordSchema,
      windowIds,
    }),
    readProductionRecords({
      directory: options.candidateDir,
      schema: ProductionExtractRecordSchema,
      windowIds,
    }),
  ]);
  const candidateModels = Array.dedupe(Array.map(candidates, ({ model }) => model));
  const judge = yield* judgeConfig;

  if (Option.isNone(judge.model)) {
    return yield* new ProductionCompareConfigError({
      message: "AI_MEMORY_JUDGE_MODEL is unset; the judge would fall back to the extraction model",
    });
  }
  if (Array.contains(candidateModels, judge.model.value)) {
    return yield* new ProductionCompareConfigError({
      message: `the judge model ${judge.model.value} is the candidate model; pick another judge`,
    });
  }

  const referenceById = new Map(
    Array.map(references, (record) => [record.windowId, record] as const),
  );
  const candidateById = new Map(
    Array.map(candidates, (record) => [record.windowId, record] as const),
  );
  const pairs = Array.filterMap(corpus.windows, (window) =>
    Option.all({
      reference: Option.fromNullable(referenceById.get(window.id)),
      candidate: Option.fromNullable(candidateById.get(window.id)),
    }).pipe(
      Option.filter(
        ({ reference, candidate }) => reference.error === null && candidate.error === null,
      ),
      Option.map(({ reference, candidate }): ComparePair => ({ window, reference, candidate })),
    ),
  );
  const toJudge = Array.filter(
    pairs,
    ({ reference, candidate }) => reference.memoryCount > 0 || candidate.memoryCount > 0,
  );
  const existing = yield* readProductionRecords({
    directory: recordsDir,
    schema: ProductionJudgeRecordSchema,
    windowIds,
  });
  const done = HashSet.fromIterable(Array.map(existing, ({ windowId }) => windowId));
  const pending = Array.filter(toJudge, ({ window }) => !HashSet.has(done, window.id));
  const budget = yield* makeMemoryEvalModelCallBudget();
  const cap = yield* makeProductionSpendCap({
    capUsd: options.capUsd,
    spentUsd: Array.reduce(existing, 0, (total, record) => total + (record.usage.costUsd ?? 0)),
    completed: Array.filter(existing, ({ judged }) => judged).length,
  });
  const progress = yield* makeEvalProgress("production-compare", pending.length);

  yield* progress.note(
    `judge ${judge.model.value} at ${Option.getOrElse(judge.reasoning, () => "none")} reasoning on ${pending.length} of ${toJudge.length} windows with memories on either side`,
  );
  const judgeAndWrite = (pair: ComparePair) =>
    budget.withPermit(judgePair(pair)).pipe(
      Effect.tap((record) =>
        writeProductionJson(path.join(recordsDir, `${pair.window.id}.json`), record),
      ),
      Effect.tap((record) =>
        progress.step(`${pair.window.id}${record.error === null ? "" : ` ${record.error}`}`),
      ),
    );

  yield* Effect.forEach(
    pending,
    (pair) =>
      pair.candidate.memoryCount === 0
        ? judgeAndWrite(pair)
        : cap
            .admit(
              productionPriorEstimate({
                capUsd: options.capUsd,
                concurrency: budget.concurrency,
                estimateUsd: JUDGE_PRIOR_ESTIMATE_USD,
              }),
            )
            .pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.void,
                  onSome: (reservation) =>
                    judgeAndWrite(pair).pipe(
                      Effect.tap((record) => cap.settle(reservation, record.usage.costUsd)),
                    ),
                }),
              ),
            ),
    { concurrency: budget.concurrency, discard: true },
  );

  const spend = yield* cap.current;
  const judgeRecords = yield* readProductionRecords({
    directory: recordsDir,
    schema: ProductionJudgeRecordSchema,
    windowIds,
  });
  const judgeById = new Map(
    Array.map(judgeRecords, (record) => [record.windowId, record] as const),
  );
  const judgedOf = (selected: ReadonlyArray<ComparePair>) =>
    Array.filterMap(selected, ({ window }) => Option.fromNullable(judgeById.get(window.id)));
  const report = {
    mode: "production-compare" as const,
    corpusHash: corpus.manifest.corpusHash,
    judge: {
      model: judge.model.value,
      reasoning: Option.getOrElse(judge.reasoning, () => "none (judge default)"),
      costUsd: Array.reduce(
        judgeRecords,
        0,
        (total, record) => total + (record.usage.costUsd ?? 0),
      ),
      stopped: Option.getOrNull(spend.stopped),
    },
    integrity: {
      windows: corpus.windows.length,
      referenceRecords: references.length,
      candidateRecords: candidates.length,
      comparablePairs: pairs.length,
      toJudge: toJudge.length,
      judgeRecords: judgeRecords.length,
      notJudged: toJudge.length - judgedOf(toJudge).length,
    },
    deviations: [
      "Reference memories are the reference run's decoded operations (what production would write without a repair call), mapped to required gold entries mechanically: id ref-N, the memory's own text, kind, salience and scope, its entity names, no supersedes and no relations.",
      "A window where the candidate wrote nothing is scored without a judge call: every reference memory is missing.",
      "Agreement treats the reference model as gold. It measures how closely the candidate reproduces the reference, not which of the two is right.",
    ],
    overall: comparisonSection(pairs, judgedOf(toJudge)),
    byKind: Record.map(
      Array.groupBy(pairs, ({ window }) => window.sourceKind),
      (kindPairs) =>
        comparisonSection(
          kindPairs,
          judgedOf(
            Array.filter(
              kindPairs,
              ({ reference, candidate }) => reference.memoryCount > 0 || candidate.memoryCount > 0,
            ),
          ),
        ),
    ),
  };

  yield* writeProductionJson(path.join(outDir, COMPARE_REPORT_FILE), report);

  return report;
});
