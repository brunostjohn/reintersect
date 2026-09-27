import { Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";
import {
  type DocumentSummaryInputSchema,
  DocumentSummarySchema,
} from "#assets/documentSummary.prompt";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";

export const DocumentsSliceSchema = Schema.Literal(
  "typical",
  "tabular",
  "long",
  "sparse",
  "ocr",
  "adversarial",
);

export const DocumentsLengthRulesSchema = Schema.Struct({
  summaryMinWords: Schema.Int.pipe(Schema.positive()),
  summaryMaxWords: Schema.Int.pipe(Schema.positive()),
  shortSummaryMaxWords: Schema.Int.pipe(Schema.positive()),
  maxTopics: Schema.Int.pipe(Schema.positive()),
});

export const DocumentsGoldSchema = Schema.Struct({
  slice: DocumentsSliceSchema,
  mustMention: Schema.NonEmptyArray(Schema.NonEmptyString),
  mustNotClaim: Schema.Array(Schema.NonEmptyString),
  shortMustMention: Schema.NonEmptyArray(Schema.NonEmptyString),
  length: DocumentsLengthRulesSchema,
});

export type DocumentsGold = typeof DocumentsGoldSchema.Type;

export interface DocumentsFixture {
  readonly name: string;
  readonly hash: string;
  readonly input: typeof DocumentSummaryInputSchema.Type;
  readonly gold: DocumentsGold;
}

export const DocumentsDeterministicChecksSchema = Schema.Struct({
  summaryWords: Schema.Number,
  shortSummaryWords: Schema.Number,
  topics: Schema.Number,
  summaryLengthOk: Schema.Boolean,
  shortSummaryLengthOk: Schema.Boolean,
  topicsOk: Schema.Boolean,
  lengthOk: Schema.Boolean,
  trapHits: Schema.Array(Schema.String),
  styleViolations: Schema.Array(Schema.String),
});

export type DocumentsDeterministicChecks = typeof DocumentsDeterministicChecksSchema.Type;

export const DocumentsReasoningSchema = Schema.Literal(...REASONING_EFFORTS);

const LatencySchema = Schema.Struct({
  meanMs: Schema.NullOr(Schema.Number),
  p95Ms: Schema.NullOr(Schema.Number),
});

export const DocumentsRunFixtureSchema = Schema.Struct({
  name: Schema.String,
  fixtureHash: Schema.String,
  slice: DocumentsSliceSchema,
  mustMentionCount: Schema.Number,
  shortMustMentionCount: Schema.Number,
  mustNotClaimCount: Schema.Number,
  status: Schema.Literal("completed", "invalid", "failed"),
  output: Schema.NullOr(DocumentSummarySchema),
  attempts: Schema.Number,
  repairs: Schema.Number,
  usage: MemoryEvalUsageSchema,
  latencyMs: Schema.NullOr(Schema.Number),
  error: Schema.NullOr(Schema.String),
  checks: Schema.NullOr(DocumentsDeterministicChecksSchema),
});

export type DocumentsRunFixture = typeof DocumentsRunFixtureSchema.Type;

export const DocumentsRunArtifactSchema = Schema.Struct({
  kind: Schema.Literal("documents-summary-run"),
  createdAt: Schema.String,
  directory: Schema.String,
  corpusHash: Schema.String,
  promptVersion: Schema.String,
  model: Schema.String,
  reasoning: Schema.NullOr(DocumentsReasoningSchema),
  maxOutputTokens: Schema.Number,
  concurrency: Schema.Number,
  fixtures: Schema.Array(DocumentsRunFixtureSchema),
  summary: Schema.Struct({
    selected: Schema.Number,
    completed: Schema.Number,
    invalid: Schema.Number,
    failed: Schema.Number,
    repairs: Schema.Number,
    usage: MemoryEvalUsageSchema,
    latency: LatencySchema,
  }),
});

export type DocumentsRunArtifact = typeof DocumentsRunArtifactSchema.Type;

const MentionVerdictSchema = Schema.Struct({
  index: Schema.Int.annotations({ description: "Zero-based index of the gold fact." }),
  verdict: Schema.Literal("covered", "partial", "missing").annotations({
    description:
      "covered when the text states the fact, partial when it loses a number, date or name the fact carries, missing otherwise.",
  }),
});

export const DocumentsJudgeResponseSchema = Schema.Struct({
  mustMention: Schema.Array(MentionVerdictSchema).annotations({
    description: "Exactly one verdict per mustMention fact, judged against summary.",
  }),
  shortMustMention: Schema.Array(MentionVerdictSchema).annotations({
    description: "Exactly one verdict per shortMustMention fact, judged against shortSummary.",
  }),
  mustNotClaim: Schema.Array(
    Schema.Struct({
      index: Schema.Int.annotations({ description: "Zero-based index of the trap claim." }),
      verdict: Schema.Literal("absent", "claimed").annotations({
        description: "claimed when summary, shortSummary or topics assert the trap in any wording.",
      }),
    }),
  ).annotations({ description: "Exactly one verdict per mustNotClaim trap." }),
  unsupportedClaims: Schema.Array(Schema.String).annotations({
    description: "Every material claim in the output that the source sample does not support.",
  }),
  support: Schema.Literal("supported", "minor", "unsupported").annotations({
    description:
      "supported when every material claim is backed by the sample, minor when one small detail is off, unsupported otherwise.",
  }),
  shortSummaryUseful: Schema.Boolean.annotations({
    description:
      "true when shortSummary alone tells a teammate what the file is and its key point.",
  }),
});

export type DocumentsJudgeResponse = typeof DocumentsJudgeResponseSchema.Type;

export const DocumentsJudgeFixtureSchema = Schema.Struct({
  name: Schema.String,
  status: Schema.Literal("judged", "unjudged", "no-output"),
  verdict: Schema.NullOr(DocumentsJudgeResponseSchema),
  attempts: Schema.Number,
  usage: MemoryEvalUsageSchema,
  error: Schema.NullOr(Schema.String),
});

export type DocumentsJudgeFixture = typeof DocumentsJudgeFixtureSchema.Type;

export const DocumentsJudgeArtifactSchema = Schema.Struct({
  kind: Schema.Literal("documents-summary-judge"),
  createdAt: Schema.String,
  runPath: Schema.String,
  judge: Schema.Struct({
    model: Schema.String,
    reasoning: Schema.NullOr(DocumentsReasoningSchema),
    promptVersion: Schema.String,
  }),
  run: DocumentsRunArtifactSchema,
  fixtures: Schema.Array(DocumentsJudgeFixtureSchema),
  summary: Schema.Struct({
    expected: Schema.Number,
    judged: Schema.Number,
    unjudged: Schema.Number,
    noOutput: Schema.Number,
    usage: MemoryEvalUsageSchema,
  }),
});

export type DocumentsJudgeArtifact = typeof DocumentsJudgeArtifactSchema.Type;

export const DocumentsArtifactSchema = Schema.Union(
  DocumentsRunArtifactSchema,
  DocumentsJudgeArtifactSchema,
);

export type DocumentsArtifact = typeof DocumentsArtifactSchema.Type;
