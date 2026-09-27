import { Schema } from "effect";

export type BackfillJsonValue =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<BackfillJsonValue>
  | { readonly [key: string]: BackfillJsonValue };

export const JsonValueSchema: Schema.Schema<BackfillJsonValue> = Schema.suspend(() =>
  Schema.Union(
    Schema.String,
    Schema.JsonNumber,
    Schema.Boolean,
    Schema.Null,
    Schema.Array(JsonValueSchema),
    Schema.Record({ key: Schema.String, value: JsonValueSchema }),
  ),
).annotations({ identifier: "BackfillJsonValue" });

export const JsonObjectSchema = Schema.Record({ key: Schema.String, value: JsonValueSchema });

export type JsonObject = typeof JsonObjectSchema.Type;

export const BackfillScopeSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("all") }),
  Schema.Struct({
    kind: Schema.Literal("workspaces"),
    workspaceIds: Schema.Array(Schema.NonEmptyString).pipe(Schema.minItems(1)),
  }),
);

export type BackfillScope = typeof BackfillScopeSchema.Type;

export const BackfillCursorSchema = Schema.Struct({
  phase: Schema.Int.pipe(Schema.nonNegative()),
  after: Schema.NullOr(Schema.String),
});

export type BackfillCursor = typeof BackfillCursorSchema.Type;

export const BackfillTargetSchema = Schema.Struct({
  kind: Schema.NonEmptyString,
  id: Schema.NonEmptyString,
  workspaceIds: Schema.Array(Schema.String),
  attributes: JsonObjectSchema,
});

export type BackfillTarget = typeof BackfillTargetSchema.Type;

export interface BackfillContext {
  readonly scope: BackfillScope;
  readonly cutoff: Date;
  readonly parameters: JsonObject;
}

export interface DiscoverBackfillOptions extends BackfillContext {
  readonly cursor: BackfillCursor | null;
}

export interface ProcessBackfillOptions extends BackfillContext {
  readonly target: BackfillTarget;
  readonly checkpoint: JsonObject | null;
  readonly itemId: string;
  readonly runId: string;
}

export interface BackfillPage {
  readonly items: ReadonlyArray<BackfillTarget>;
  readonly nextCursor: BackfillCursor | null;
}

export type BackfillOutcome =
  | { readonly status: "succeeded"; readonly metrics?: Readonly<Record<string, number>> }
  | { readonly status: "skipped"; readonly reason: string }
  | { readonly status: "pending"; readonly checkpoint: JsonObject };

export const RUN_TERMINAL_STATUSES = [
  "completed",
  "completed_with_errors",
  "failed",
  "cancelled",
] as const;

export const RUN_ACTIVE_STATUSES = [
  "queued",
  "running",
  "pausing",
  "paused",
  "cancelling",
] as const;

export const ITEM_TERMINAL_STATUSES = ["succeeded", "skipped", "failed", "cancelled"] as const;

export class BackfillNotFound extends Schema.TaggedError<BackfillNotFound>()("BackfillNotFound", {
  message: Schema.String,
}) {}

export class BackfillInvalidRequest extends Schema.TaggedError<BackfillInvalidRequest>()(
  "BackfillInvalidRequest",
  { message: Schema.String },
) {}

export class BackfillConflict extends Schema.TaggedError<BackfillConflict>()("BackfillConflict", {
  message: Schema.String,
  runId: Schema.optional(Schema.String),
}) {}

export class BackfillVersionMismatch extends Schema.TaggedError<BackfillVersionMismatch>()(
  "BackfillVersionMismatch",
  { message: Schema.String },
) {}

export class BackfillItemFailed extends Schema.TaggedError<BackfillItemFailed>()(
  "BackfillItemFailed",
  { code: Schema.String },
) {}

export class BackfillQueueUnavailable extends Schema.TaggedError<BackfillQueueUnavailable>()(
  "BackfillQueueUnavailable",
  {},
) {}
