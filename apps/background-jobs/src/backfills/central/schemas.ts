import { Schema } from "effect";
import { BackfillScopeSchema, JsonObjectSchema } from "./types";

const limits = {
  concurrency: Schema.Int.pipe(Schema.between(1, 10)),
  itemsPerMinute: Schema.Int.pipe(Schema.between(1, 600)),
};

export const StartBackfillSchema = Schema.Struct({
  backfillId: Schema.NonEmptyString,
  mode: Schema.Literal("preview", "execute"),
  scope: BackfillScopeSchema,
  parameters: JsonObjectSchema,
  limits: Schema.optional(
    Schema.Struct({
      concurrency: Schema.optional(limits.concurrency),
      itemsPerMinute: Schema.optional(limits.itemsPerMinute),
    }),
  ),
  requestId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  note: Schema.optional(Schema.String.pipe(Schema.maxLength(2000))),
});

export type StartBackfillRequest = typeof StartBackfillSchema.Type;

export const ControlBackfillSchema = Schema.Struct({
  runId: Schema.NonEmptyString,
  action: Schema.Literal("pause", "resume", "cancel", "retry_failed", "update_limits"),
  limits: Schema.optional(Schema.Struct(limits)),
  requestId: Schema.optional(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128))),
});

export type ControlBackfillRequest = typeof ControlBackfillSchema.Type;

export const PaginationFields = {
  after: Schema.optional(Schema.String),
  limit: Schema.optionalWith(Schema.Int.pipe(Schema.between(1, 100)), { default: () => 50 }),
};

export const ListBackfillRunsSchema = Schema.Struct({
  ...PaginationFields,
  backfillId: Schema.optional(Schema.String),
  workspaceId: Schema.optional(Schema.String),
  mode: Schema.optional(Schema.Literal("preview", "execute")),
  status: Schema.optional(
    Schema.Literal(
      "queued",
      "running",
      "pausing",
      "paused",
      "cancelling",
      "cancelled",
      "completed",
      "completed_with_errors",
      "failed",
    ),
  ),
});

export const ListBackfillItemsSchema = Schema.Struct({
  ...PaginationFields,
  runId: Schema.NonEmptyString,
  workspaceId: Schema.optional(Schema.String),
  status: Schema.optional(
    Schema.Literal("pending", "running", "waiting", "succeeded", "skipped", "failed", "cancelled"),
  ),
});
