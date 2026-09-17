import { Schema } from "effect";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";

const ProducedIndexSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

export const MemoryJudgeMatchSchema = Schema.Struct({
  goldId: Schema.String.pipe(Schema.nonEmptyString()),
  producedIndex: Schema.NullOr(ProducedIndexSchema),
  verdict: Schema.Literal("equivalent", "partial", "missing"),
  reason: Schema.String,
});

export const MemoryJudgeExtraSchema = Schema.Struct({
  producedIndex: ProducedIndexSchema,
  verdict: Schema.Literal("acceptable", "noise", "wrong"),
  reason: Schema.String,
});

export const MemoryJudgeResponseSchema = Schema.Struct({
  matches: Schema.Array(MemoryJudgeMatchSchema),
  extras: Schema.Array(MemoryJudgeExtraSchema),
});

export class MemoryJudgeError extends Schema.TaggedError<MemoryJudgeError>()("MemoryJudgeError", {
  message: Schema.String,
  attempts: Schema.Number,
  unaccountedUsageCalls: Schema.Number,
  usage: MemoryEvalUsageSchema,
}) {}

export class InvalidMemoryJudgeMatchError extends Schema.TaggedError<InvalidMemoryJudgeMatchError>()(
  "InvalidMemoryJudgeMatchError",
  { issues: Schema.Array(Schema.String) },
) {}
