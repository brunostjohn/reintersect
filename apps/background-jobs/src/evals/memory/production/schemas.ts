import {
  MemoryExtractionSourceSchema,
  MemoryExtractionWireSchema,
  MemoryMemberDirectorySourceSchema,
  MemorySourceKindLiteral,
} from "@reintersect/agent-memory";
import { Schema } from "effect";
import { MemoryJudgeResponseSchema } from "#evals/memory/judge/schemas";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";

export const PRODUCTION_CORPUS_VERSION = "memory-production-corpus/1";

export const PRODUCTION_LINK_CONFIDENCES = ["exact", "weak", "ambiguous"] as const;

export const PRODUCTION_CHAIN_CONFIDENCES = ["single", ...PRODUCTION_LINK_CONFIDENCES] as const;

export const PRODUCTION_CHAIN_STARTS = [
  "session_start",
  "orphan",
  "continued",
  "unchained",
] as const;

export const PRODUCTION_SPLIT_REASONS = [
  "idle",
  "span",
  "events",
  "chars",
  "roster",
  "chain_end",
  "unchained",
] as const;

export const ProductionModelInputSchema = Schema.Struct({
  ...MemoryExtractionSourceSchema.omit("identities").fields,
  members: Schema.optionalWith(Schema.Array(MemoryMemberDirectorySourceSchema), {
    default: () => [],
  }),
});

export const ProductionWindowSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^[a-z0-9-]+$/u)),
  sourceKind: MemorySourceKindLiteral,
  modelInput: ProductionModelInputSchema,
  constituentTraceIds: Schema.NonEmptyArray(Schema.String),
  startedAt: Schema.String,
  endedAt: Schema.String,
  sessionKey: Schema.NullOr(Schema.String),
  chainConfidence: Schema.Literal(...PRODUCTION_CHAIN_CONFIDENCES),
  chainStart: Schema.Literal(...PRODUCTION_CHAIN_STARTS),
  splitReason: Schema.Literal(...PRODUCTION_SPLIT_REASONS),
  originalModels: Schema.Array(Schema.String),
  originalPromptVersions: Schema.Array(Schema.String),
  originalMemoryCount: Schema.Number,
  originalCostUsd: Schema.Number,
  originalInputTokens: Schema.Number,
  originalOutputTokens: Schema.Number,
  newMessageCount: Schema.Number,
  newMessageChars: Schema.Number,
  existingMemoryCount: Schema.Number,
  estimatedPromptChars: Schema.Number,
});

export type ProductionWindow = typeof ProductionWindowSchema.Type;

const DistributionSchema = Schema.Struct({
  count: Schema.Number,
  min: Schema.NullOr(Schema.Number),
  p50: Schema.NullOr(Schema.Number),
  p90: Schema.NullOr(Schema.Number),
  max: Schema.NullOr(Schema.Number),
  mean: Schema.NullOr(Schema.Number),
});

export type ProductionDistribution = typeof DistributionSchema.Type;

const UndecodedTraceSchema = Schema.Struct({
  traceId: Schema.String,
  reason: Schema.String,
});

export const ProductionKindReportSchema = Schema.Struct({
  sourceKind: MemorySourceKindLiteral,
  tracesListed: Schema.Number,
  errorsExcluded: Schema.Number,
  quota: Schema.Number,
  slicesFetched: Schema.Number,
  tracesFetched: Schema.Number,
  missingContent: Schema.Number,
  undecoded: Schema.Array(UndecodedTraceSchema),
  ownerExcluded: Schema.Number,
  poolWindows: Schema.Number,
  poolNonEmpty: Schema.Number,
  poolConstituents: DistributionSchema,
  poolNewMessageChars: DistributionSchema,
  windows: Schema.Number,
  nonEmptyWindows: Schema.Number,
  emptyWindows: Schema.Number,
  distinctOwners: Schema.Number,
  estimatedCallsInPeriod: Schema.Number,
});

export type ProductionKindReport = typeof ProductionKindReportSchema.Type;

const AmbiguousJoinSchema = Schema.Struct({
  traceId: Schema.String,
  candidates: Schema.Number,
});

export const ProductionManifestSchema = Schema.Struct({
  version: Schema.Literal(PRODUCTION_CORPUS_VERSION),
  createdAt: Schema.String,
  source: Schema.Struct({
    host: Schema.String,
    projectId: Schema.Number,
    event: Schema.String,
    spanName: Schema.String,
    filters: Schema.Array(Schema.String),
  }),
  parameters: Schema.Struct({
    days: Schema.Number,
    perKind: Schema.Number,
    maxWindows: Schema.NullOr(Schema.Number),
    ownerFilter: Schema.Boolean,
    seed: Schema.String,
    sliceHours: Schema.Number,
    since: Schema.String,
    until: Schema.String,
  }),
  corpusHash: Schema.String,
  windowCount: Schema.Number,
  windows: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      sourceKind: MemorySourceKindLiteral,
      originalMemoryCount: Schema.Number,
    }),
  ),
  kinds: Schema.Array(ProductionKindReportSchema),
  chaining: Schema.Struct({
    sessionStarts: Schema.Number,
    orphans: Schema.Number,
    links: Schema.Struct({ exact: Schema.Number, weak: Schema.Number, ambiguous: Schema.Number }),
    ambiguousJoins: Schema.Array(AmbiguousJoinSchema),
    reextractionsDropped: Schema.Number,
    splitReasons: Schema.Record({ key: Schema.String, value: Schema.Number }),
    multiPromptVersionWindows: Schema.Number,
  }),
  sizes: Schema.Struct({
    newMessageChars: DistributionSchema,
    newMessageCount: DistributionSchema,
    constituents: DistributionSchema,
    existingMemories: DistributionSchema,
  }),
  deviations: Schema.Array(Schema.String),
});

export type ProductionManifest = typeof ProductionManifestSchema.Type;

const NullableCount = Schema.NullOr(Schema.Number);

export const ProductionExtractUsageSchema = Schema.Struct({
  inputTokens: NullableCount,
  outputTokens: NullableCount,
  reasoningTokens: NullableCount,
  cacheReadTokens: NullableCount,
  cacheWriteTokens: NullableCount,
  cacheReportingExclusive: Schema.NullOr(Schema.Boolean),
});

export type ProductionExtractUsage = typeof ProductionExtractUsageSchema.Type;

export const ProductionExtractRecordSchema = Schema.Struct({
  windowId: Schema.String,
  sourceKind: MemorySourceKindLiteral,
  model: Schema.String,
  answeredModel: Schema.NullOr(Schema.String),
  reasoning: Schema.NullOr(Schema.String),
  promptVersion: Schema.NullOr(Schema.String),
  wire: Schema.NullOr(MemoryExtractionWireSchema),
  decodeOk: Schema.Boolean,
  memoryCount: Schema.Number,
  wireMemoryCount: Schema.Number,
  validationIssues: Schema.Number,
  usage: ProductionExtractUsageSchema,
  costUsd: Schema.NullOr(Schema.Number),
  durationMs: Schema.NullOr(Schema.Number),
  error: Schema.NullOr(Schema.String),
  writtenAt: Schema.String,
});

export type ProductionExtractRecord = typeof ProductionExtractRecordSchema.Type;

export const ProductionGateRecordSchema = Schema.Struct({
  windowId: Schema.String,
  sourceKind: MemorySourceKindLiteral,
  model: Schema.String,
  questionsVersion: Schema.String,
  probability: Schema.NullOr(Schema.Number),
  answers: Schema.Unknown,
  usage: Schema.Struct({ inputTokens: NullableCount, outputTokens: NullableCount }),
  durationMs: Schema.NullOr(Schema.Number),
  error: Schema.NullOr(Schema.String),
  writtenAt: Schema.String,
});

export type ProductionGateRecord = typeof ProductionGateRecordSchema.Type;

export const ProductionJudgeScoreSchema = Schema.Struct({
  requiredGold: Schema.Number,
  producedCount: Schema.Number,
  equivalent: Schema.Number,
  partial: Schema.Number,
  missing: Schema.Number,
  matchedProduced: Schema.Number,
  acceptableExtras: Schema.Number,
  noiseExtras: Schema.Number,
  wrongExtras: Schema.Number,
});

export type ProductionJudgeScore = typeof ProductionJudgeScoreSchema.Type;

export const ProductionJudgeRecordSchema = Schema.Struct({
  windowId: Schema.String,
  sourceKind: MemorySourceKindLiteral,
  referenceCount: Schema.Number,
  candidateCount: Schema.Number,
  judged: Schema.Boolean,
  model: Schema.NullOr(Schema.String),
  reasoning: Schema.NullOr(Schema.String),
  promptVersion: Schema.NullOr(Schema.String),
  verdicts: Schema.NullOr(MemoryJudgeResponseSchema),
  score: Schema.NullOr(ProductionJudgeScoreSchema),
  usage: MemoryEvalUsageSchema,
  error: Schema.NullOr(Schema.String),
  writtenAt: Schema.String,
});

export type ProductionJudgeRecord = typeof ProductionJudgeRecordSchema.Type;

export class ProductionCorpusError extends Schema.TaggedError<ProductionCorpusError>()(
  "ProductionCorpusError",
  { message: Schema.String },
) {}
