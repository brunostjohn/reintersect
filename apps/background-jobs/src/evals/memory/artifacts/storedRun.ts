import { MemoryExtractionWireSchema, MemoryKindSchema } from "@reintersect/agent-memory";
import { Array, Option, Order, pipe, Schema } from "effect";
import { duplicates } from "#evals/memory/judge/gold";

const StoredProducedMemorySchema = Schema.Struct({
  index: Schema.Number,
  operation: Schema.Literal("add", "supersede"),
  text: Schema.String,
  kind: MemoryKindSchema,
  scopeKey: Schema.String,
});

const StoredMemoryRouteSchema = Schema.Literal("openrouter", "subscription");

const StoredMemoryUsageSchema = Schema.Struct({
  calls: Schema.optional(Schema.Number),
  costUsd: Schema.optional(Schema.NullOr(Schema.Number)),
  inputTokens: Schema.optional(Schema.NullOr(Schema.Number)),
  outputTokens: Schema.optional(Schema.NullOr(Schema.Number)),
  totalTokens: Schema.optional(Schema.NullOr(Schema.Number)),
  reasoningTokens: Schema.optional(Schema.NullOr(Schema.Number)),
  cachedInputTokens: Schema.optional(Schema.NullOr(Schema.Number)),
});

const StoredMemoryCallSchema = Schema.Struct({
  call: Schema.Literal("initial", "repair"),
  route: StoredMemoryRouteSchema,
  provider: Schema.String,
  model: Schema.String,
  durationMs: Schema.Number,
  fallbackReason: Schema.optional(Schema.NullOr(Schema.String)),
  usage: Schema.optional(StoredMemoryUsageSchema),
});

const StoredMemoryResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("completed", "failed"),
  model: Schema.optional(Schema.NullOr(Schema.String)),
  reasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
  promptVersion: Schema.optional(Schema.String),
  repairAttempted: Schema.optional(Schema.Boolean),
  route: Schema.optional(StoredMemoryRouteSchema),
  provider: Schema.optional(Schema.NullOr(Schema.String)),
  routeIntegrity: Schema.optional(Schema.Literal("native", "fallback")),
  modelDurationMs: Schema.optional(Schema.NullOr(Schema.Number)),
  calls: Schema.optional(Schema.Array(StoredMemoryCallSchema)),
  wire: Schema.optional(MemoryExtractionWireSchema),
  produced: Schema.optional(Schema.Array(StoredProducedMemorySchema)),
});

export const StoredMemoryRunSchema = Schema.Struct({
  mode: Schema.optional(Schema.String),
  selectedFixtureNames: Schema.optional(Schema.Array(Schema.String)),
  runCount: Schema.optional(Schema.Number),
  summary: Schema.optional(
    Schema.Struct({
      extractionPromptVersion: Schema.optional(Schema.String),
      extractionModel: Schema.optional(Schema.NullOr(Schema.String)),
      extractionReasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
  results: Schema.Array(StoredMemoryResultSchema),
});

export type StoredMemoryRun = typeof StoredMemoryRunSchema.Type;
export type StoredMemoryResult = StoredMemoryRun["results"][number];

const StoredJudgeMatchSchema = Schema.Struct({
  goldId: Schema.String,
  producedIndex: Schema.NullOr(Schema.Number),
  verdict: Schema.Literal("equivalent", "partial", "missing"),
  reason: Schema.optionalWith(Schema.String, { default: () => "" }),
});

const StoredJudgeExtraSchema = Schema.Struct({
  producedIndex: Schema.Number,
  verdict: Schema.Literal("acceptable", "noise", "wrong"),
  reason: Schema.optionalWith(Schema.String, { default: () => "" }),
});

const StoredMemoryJudgeResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("scored", "judgeFailed", "notJudged"),
  judgeModel: Schema.optional(Schema.NullOr(Schema.String)),
  judgePromptVersion: Schema.optional(Schema.NullOr(Schema.String)),
  judgeReasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
  error: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
  verdicts: Schema.optional(
    Schema.Struct({
      matches: Schema.Array(StoredJudgeMatchSchema),
      extras: Schema.Array(StoredJudgeExtraSchema),
    }),
  ),
});

export const StoredMemoryJudgeRunSchema = Schema.Struct({
  summary: Schema.optional(
    Schema.Struct({
      runPath: Schema.optional(Schema.String),
      judgeModel: Schema.optional(Schema.NullOr(Schema.String)),
      judgePromptVersion: Schema.optional(Schema.NullOr(Schema.String)),
      judgeReasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
  results: Schema.Array(StoredMemoryJudgeResultSchema),
});

type StoredMemoryJudgeRun = typeof StoredMemoryJudgeRunSchema.Type;

export type StoredMemoryJudgeResult = StoredMemoryJudgeRun["results"][number];

export const uniqueStrings = (values: ReadonlyArray<string>) =>
  pipe(values, Array.sort(Order.string), Array.dedupe);

export const duplicateFixtureNames = (results: ReadonlyArray<{ readonly fixture: string }>) =>
  uniqueStrings(duplicates(Array.map(results, (result) => result.fixture)));

export const findStoredResult = <A extends { readonly fixture: string }>(
  results: ReadonlyArray<A>,
  fixture: string,
) => Array.findFirst(results, (result) => result.fixture === fixture);

export const firstDefined = (values: ReadonlyArray<string | null | undefined>) =>
  Option.getOrNull(
    Array.findFirst(values, (value): value is string => value !== null && value !== undefined),
  );

export const storedPromptVersions = (run: StoredMemoryRun) =>
  uniqueStrings(
    Array.flatMap(
      [
        run.summary?.extractionPromptVersion,
        ...Array.map(run.results, (result) => result.promptVersion),
      ],
      (value) => (value === undefined || value === null ? [] : [value]),
    ),
  );
