import {
  IdSchema,
  IsoTimestampSchema,
  PromiseCheckInputSchema,
  PromiseCheckVerdictSchema,
  PromiseSourceSchema,
} from "@reintersect/chat-structuring/contract";
import { Schema } from "effect";
import { PromiseCheckAnswerSchema } from "#dmExtras/promises/checkPrompt";
import { DM_TASK_LOG_OUTCOMES, STRICT } from "#evals/structuring/promise/replaySchema";

export const LoggedCheckRowSchema = Schema.Struct({
  id: IdSchema,
  task: Schema.Literal("promise_check"),
  source: PromiseSourceSchema,
  createdAt: IsoTimestampSchema,
  promptVersion: Schema.String,
  privacy: Schema.Boolean,
  messageIds: Schema.Array(IdSchema),
  aliases: Schema.Record({ key: Schema.String, value: IdSchema }),
  input: PromiseCheckInputSchema,
  output: Schema.NullOr(PromiseCheckAnswerSchema),
  outcome: Schema.Literal(...DM_TASK_LOG_OUTCOMES),
}).annotations(STRICT);

export type LoggedCheckRow = typeof LoggedCheckRowSchema.Type;

export const CheckLabelSchema = Schema.Struct({
  id: IdSchema,
  verdict: PromiseCheckVerdictSchema,
  evidenceMessageId: Schema.NullOr(IdSchema),
  hard: Schema.Boolean,
  note: Schema.String,
}).annotations(STRICT);

export type CheckLabel = typeof CheckLabelSchema.Type;
