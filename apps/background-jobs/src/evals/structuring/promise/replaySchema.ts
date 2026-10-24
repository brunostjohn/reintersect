import type { DmTaskLogOutcome } from "@reintersect/database/generatedClient";
import {
  IdSchema,
  IsoTimestampSchema,
  PromiseAliasSchema,
  PromiseInputSchema,
  PromiseOutputSchema,
  PromiseSourceSchema,
} from "@reintersect/chat-structuring/contract";
import { Schema } from "effect";

export const DM_TASK_LOG_OUTCOMES = [
  "logged",
  "applied",
  "belowCutoff",
  "ignoredChange",
  "repairFailed",
  "skipped",
  "failed",
] as const satisfies ReadonlyArray<DmTaskLogOutcome>;

export const STRICT = { parseOptions: { onExcessProperty: "error" } } as const;

export const PROMISE_LABEL_VERDICTS = ["keep", "drop", "vague"] as const;

export type PromiseLabelVerdict = (typeof PROMISE_LABEL_VERDICTS)[number];

export const LoggedPromiseRowSchema = Schema.Struct({
  id: IdSchema,
  task: Schema.Literal("promise"),
  source: PromiseSourceSchema,
  createdAt: IsoTimestampSchema,
  promptVersion: Schema.String,
  privacy: Schema.Boolean,
  messageIds: Schema.Array(IdSchema),
  aliases: Schema.Record({ key: PromiseAliasSchema, value: IdSchema }),
  input: PromiseInputSchema,
  output: Schema.NullOr(PromiseOutputSchema),
  outcome: Schema.Literal(...DM_TASK_LOG_OUTCOMES),
}).annotations(STRICT);

export type LoggedPromiseRow = typeof LoggedPromiseRowSchema.Type;

export const StoredPromiseRowSchema = Schema.Struct({
  id: IdSchema,
  source: PromiseSourceSchema,
  createdAt: Schema.String,
  text: Schema.String,
  status: Schema.Literal("open", "done", "dropped", "withdrawn"),
  closedKind: Schema.NullOr(Schema.String),
  dueAt: Schema.NullOr(Schema.String),
  confidence: Schema.Number,
  dmMessageId: Schema.NullOr(IdSchema),
  chatMessageId: Schema.NullOr(IdSchema),
  callId: Schema.NullOr(IdSchema),
  sourceKey: Schema.String,
  ownerMemberId: IdSchema,
}).annotations(STRICT);

export type StoredPromiseRow = typeof StoredPromiseRowSchema.Type;

export const PromiseVerdictLabelSchema = Schema.Struct({
  id: IdSchema,
  verdict: Schema.Literal(...PROMISE_LABEL_VERDICTS),
  class: Schema.String,
  note: Schema.String,
}).annotations(STRICT);

export type PromiseVerdictLabel = typeof PromiseVerdictLabelSchema.Type;
