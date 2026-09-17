import type { MemoryBenchExtractionCache } from "#evals/memory/bench/ingest/cache";
import type { MemoryBenchIngestBudget } from "#evals/memory/bench/ingest/ingest";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type {
  MemoryBenchIngestRecord,
  MemoryBenchmarkCase,
  MemoryBenchQuestion,
} from "#evals/memory/bench/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryModelRoute } from "#memory/types";
import { Array, Effect, Option } from "effect";
import { memoryBenchBaseSessions } from "#evals/memory/bench/groups";
import { cleanupMemoryBenchCase } from "#evals/memory/bench/ingest/cleanup";
import { ingestMemoryBenchmarkCase } from "#evals/memory/bench/ingest/ingest";
import { prepareMemoryBenchCase } from "#evals/memory/bench/ingest/scratch";
import { sumOf } from "#evals/memory/runs/latency";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

export interface MemoryBenchBase {
  readonly baseCaseId: string;
  readonly ingest: MemoryBenchIngestRecord;
  readonly scratch: MemoryBenchScratch;
}

export interface PrepareMemoryBenchBaseOptions {
  readonly baseCaseId: string;
  readonly benchCase: MemoryBenchmarkCase;
  readonly budget?: MemoryBenchIngestBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly halt?: MemoryEvalHalt;
  readonly route?: MemoryModelRoute;
}

const memoryBenchBaseCase = (
  benchCase: MemoryBenchmarkCase,
  baseCaseId: string,
): MemoryBenchmarkCase => ({
  ...benchCase,
  caseId: `base-${baseCaseId}`,
  baseCaseId: null,
  addedSessionIds: Array.empty<string>(),
  sessions: memoryBenchBaseSessions(benchCase),
  questions: Array.empty<MemoryBenchQuestion>(),
});

export const prepareMemoryBenchBase = Effect.fn("evals.memory.bench.prepareBase")(function* ({
  baseCaseId,
  benchCase,
  budget,
  cache,
  halt,
  route,
}: PrepareMemoryBenchBaseOptions) {
  const baseCase = memoryBenchBaseCase(benchCase, baseCaseId);
  const scratch = yield* prepareMemoryBenchCase({ benchCase: baseCase });
  const ingested = yield* ingestMemoryBenchmarkCase({
    benchCase: baseCase,
    budget,
    cache,
    halt,
    route,
    scratch,
  });

  return { baseCaseId, ingest: ingested.record, scratch } satisfies MemoryBenchBase;
});

export interface CleanupMemoryBenchBaseOptions {
  readonly base: MemoryBenchBase;
}

export const cleanupMemoryBenchBase = Effect.fn("evals.memory.bench.cleanupBase")(function* ({
  base,
}: CleanupMemoryBenchBaseOptions) {
  yield* cleanupMemoryBenchCase({ scratch: base.scratch });
});

export interface CombineMemoryBenchIngestOptions {
  readonly caseId: string;
  readonly records: ReadonlyArray<MemoryBenchIngestRecord>;
}

export const combineMemoryBenchIngestRecords = ({
  caseId,
  records,
}: CombineMemoryBenchIngestOptions): MemoryBenchIngestRecord => ({
  caseId,
  sessionsIngested: sumOf(records, (record) => record.sessionsIngested),
  windows: sumOf(records, (record) => record.windows),
  extractionCalls: sumOf(records, (record) => record.extractionCalls),
  cacheHits: sumOf(records, (record) => record.cacheHits),
  memoriesWritten: sumOf(records, (record) => record.memoriesWritten),
  usage: combineMemoryEvalUsage(Array.map(records, (record) => record.usage)),
  route: Option.getOrElse(
    Option.map(Array.head(records), (record) => record.route),
    () => "openrouter" as const,
  ),
  model: Option.getOrNull(
    Option.flatMap(
      Array.findFirst(records, (record) => record.model !== null),
      (record) => Option.fromNullable(record.model),
    ),
  ),
});
