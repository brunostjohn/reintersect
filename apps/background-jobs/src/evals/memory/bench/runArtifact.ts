import type {
  MemoryBenchCaseResult,
  MemoryBenchmark,
  MemoryBenchTier,
} from "#evals/memory/bench/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Effect, Order, pipe, Schema } from "effect";
import { EvalCorpusError, readJsonFixture } from "#evals/corpus";
import { MEMORY_BENCH_TIERS, MEMORY_BENCHMARKS } from "#evals/memory/bench/types";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";

export const MEMORY_BENCH_STOP_FILE = "STOPPED.json";

const MemoryBenchRetrievedMemorySchema = Schema.Struct({
  memoryId: Schema.String,
  text: Schema.String,
  kind: Schema.String,
  sourceSessionIds: Schema.Array(Schema.String),
  sourceTurnIds: Schema.Array(Schema.String),
});

const MemoryBenchRetrievalRecordSchema = Schema.Struct({
  hops: Schema.Literal(0, 1),
  hopHits: Schema.Number,
});

const ONE_SHOT_RETRIEVAL = { hops: 0, hopHits: 0 } as const;

const MemoryBenchAnswerRecordSchema = Schema.Struct({
  questionId: Schema.String,
  category: Schema.String,
  answer: Schema.String,
  retrieved: Schema.Array(MemoryBenchRetrievedMemorySchema),
  retrieval: Schema.optionalWith(MemoryBenchRetrievalRecordSchema, {
    default: () => ONE_SHOT_RETRIEVAL,
  }),
  evidenceSpeakers: Schema.Array(Schema.String),
  addedSessionRetrieved: Schema.NullOr(Schema.Boolean),
  contextChars: Schema.Number,
  retrievalMs: Schema.Number,
  totalMs: Schema.Number,
  usage: MemoryEvalUsageSchema,
});

const MemoryBenchJudgementSchema = Schema.Struct({
  questionId: Schema.String,
  score: Schema.Number,
  label: Schema.String,
  f1: Schema.NullOr(Schema.Number),
  bleu1: Schema.NullOr(Schema.Number),
  retrievalRecall: Schema.NullOr(Schema.Number),
  usage: MemoryEvalUsageSchema,
});

const MemoryBenchIngestRecordSchema = Schema.Struct({
  caseId: Schema.String,
  sessionsIngested: Schema.Number,
  windows: Schema.Number,
  extractionCalls: Schema.Number,
  cacheHits: Schema.Number,
  memoriesWritten: Schema.Number,
  usage: MemoryEvalUsageSchema,
  route: Schema.Literal("openrouter", "subscription"),
  model: Schema.NullOr(Schema.String),
});

const MemoryBenchArtifactSchema = Schema.Struct({
  benchmark: Schema.Literal(...MEMORY_BENCHMARKS),
  caseId: Schema.String,
  baseCaseId: Schema.NullOr(Schema.String),
  tier: Schema.Literal(...MEMORY_BENCH_TIERS),
  route: Schema.String,
  concurrency: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  retrievalMode: Schema.Literal("hybrid", "keyword"),
  answerModel: Schema.String,
  judgeModel: Schema.String,
  promptVersion: Schema.String,
  ingest: MemoryBenchIngestRecordSchema,
  answers: Schema.Array(MemoryBenchAnswerRecordSchema),
  judgements: Schema.Array(MemoryBenchJudgementSchema),
  startedAt: Schema.String,
  finishedAt: Schema.String,
  writtenAt: Schema.String,
});

export type MemoryBenchArtifact = typeof MemoryBenchArtifactSchema.Type;

const MemoryBenchStopSchema = Schema.Struct({
  benchmark: Schema.Literal(...MEMORY_BENCHMARKS),
  tier: Schema.Literal(...MEMORY_BENCH_TIERS),
  kind: Schema.Literal("cost_cap", "halt"),
  reason: Schema.String,
  casesCompleted: Schema.Number,
  spentUsd: Schema.Number,
  capUsd: Schema.Number,
  nextCaseId: Schema.NullOr(Schema.String),
  writtenAt: Schema.String,
});

export type MemoryBenchStop = typeof MemoryBenchStopSchema.Type;

export type MemoryBenchStopDraft = Omit<MemoryBenchStop, "writtenAt">;

const writeJsonAtomically = Effect.fn("evals.memory.bench.writeJson")(function* (
  destination: string,
  value: unknown,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const temporary = `${destination}.partial`;

  yield* fileSystem.makeDirectory(path.dirname(destination), { recursive: true });
  yield* fileSystem.writeFileString(temporary, `${JSON.stringify(value, null, 2)}\n`);
  yield* fileSystem.rename(temporary, destination);
});

export interface MemoryBenchCasePathOptions {
  readonly benchmark: string;
  readonly caseId: string;
  readonly outDir: string;
}

export const memoryBenchCasePath = Effect.fn("evals.memory.bench.casePath")(function* ({
  benchmark,
  caseId,
  outDir,
}: MemoryBenchCasePathOptions) {
  const path = yield* Path.Path;

  return path.join(outDir, benchmark, `${caseId}.json`);
});

export interface WriteMemoryBenchArtifactOptions {
  readonly concurrency: number;
  readonly costUsd: number | null;
  readonly outDir: string;
  readonly result: MemoryBenchCaseResult;
  readonly route: string;
  readonly tier: MemoryBenchTier;
}

export const writeMemoryBenchArtifact = Effect.fn("evals.memory.bench.writeArtifact")(function* ({
  concurrency,
  costUsd,
  outDir,
  result,
  route,
  tier,
}: WriteMemoryBenchArtifactOptions) {
  const writtenAtMs = yield* Clock.currentTimeMillis;

  const artifact = {
    ...result,
    concurrency,
    costUsd,
    route,
    tier,
    writtenAt: new Date(writtenAtMs).toISOString(),
  } satisfies MemoryBenchArtifact;
  const destination = yield* memoryBenchCasePath({
    benchmark: result.benchmark,
    caseId: result.caseId,
    outDir,
  });

  yield* writeJsonAtomically(destination, artifact);

  return artifact;
});

export interface RemoveMemoryBenchStopOptions {
  readonly benchmark: MemoryBenchmark;
  readonly outDir: string;
}

export const removeMemoryBenchStop = Effect.fn("evals.memory.bench.removeStop")(function* ({
  benchmark,
  outDir,
}: RemoveMemoryBenchStopOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* fileSystem.remove(path.join(outDir, benchmark, MEMORY_BENCH_STOP_FILE), { force: true });
});

export interface WriteMemoryBenchStopOptions {
  readonly outDir: string;
  readonly stop: MemoryBenchStopDraft;
}

export const writeMemoryBenchStop = Effect.fn("evals.memory.bench.writeStop")(function* ({
  outDir,
  stop,
}: WriteMemoryBenchStopOptions) {
  const path = yield* Path.Path;
  const writtenAtMs = yield* Clock.currentTimeMillis;

  const written = { ...stop, writtenAt: new Date(writtenAtMs).toISOString() };

  yield* writeJsonAtomically(
    path.join(outDir, stop.benchmark, MEMORY_BENCH_STOP_FILE),
    written satisfies MemoryBenchStop,
  );

  return written;
});

const benchmarkDirectories = Effect.fn("evals.memory.bench.artifactDirectories")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = yield* fileSystem.readDirectory(directory);

  return pipe(
    names,
    Array.filter((name) => Array.contains<string>(MEMORY_BENCHMARKS, name)),
    Array.sort(Order.string),
    Array.map((name) => path.join(directory, name)),
  );
});

const readMemoryBenchArtifact = (filePath: string) =>
  readJsonFixture(filePath, MemoryBenchArtifactSchema).pipe(
    Effect.catchTag(
      "ParseError",
      (cause) =>
        new EvalCorpusError({
          message: `${filePath} is not a bench artifact of the current shape, so delete it and re-run its case: ${cause.message}`,
        }),
    ),
  );

const benchmarkDirectoryArtifacts = Effect.fn("evals.memory.bench.directoryArtifacts")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = yield* fileSystem.readDirectory(directory);
  const artifactNames = pipe(
    names,
    Array.filter((name) => name.endsWith(".json") && name !== MEMORY_BENCH_STOP_FILE),
    Array.sort(Order.string),
  );

  return yield* Effect.forEach(artifactNames, (name) =>
    readMemoryBenchArtifact(path.join(directory, name)),
  );
});

export const readMemoryBenchStoppedBenchmarks = Effect.fn("evals.memory.bench.readStopped")(
  function* (directory: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* Effect.filter(MEMORY_BENCHMARKS, (benchmark) =>
      fileSystem.exists(path.join(directory, benchmark, MEMORY_BENCH_STOP_FILE)),
    );
  },
);

export const readMemoryBenchArtifacts = Effect.fn("evals.memory.bench.readArtifacts")(function* (
  directory: string,
) {
  const directories = yield* benchmarkDirectories(directory);
  const artifacts = yield* Effect.forEach(directories, benchmarkDirectoryArtifacts);

  return Array.flatten(artifacts);
});
