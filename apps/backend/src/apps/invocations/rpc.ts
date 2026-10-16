import { Rpc, RpcGroup } from "@effect/rpc";
import {
  ReintersectAppCommandNameSchema,
  ReintersectAppCommandOptionValueSchema,
  ReintersectAppInvocationSurfaceSchema,
  ReintersectAppKeySchema,
  ReintersectAppToneSchema,
} from "@reintersect/api/apps";
import { AppInvocationRejectedError } from "@reintersect/effect/services/appInvocationErrors";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { OrgRpcMiddleware } from "#middleware/org/definition";

const Identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const RunAppCommandPayload = Schema.Struct({
  installId: Identifier,
  command: ReintersectAppCommandNameSchema,
  options: Schema.Record({
    key: ReintersectAppKeySchema,
    value: ReintersectAppCommandOptionValueSchema,
  }),
  surface: ReintersectAppInvocationSurfaceSchema,
});

export const AppMessageActionTargetSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("comment"), id: Identifier }),
  Schema.Struct({ kind: Schema.Literal("message"), id: Identifier }),
  Schema.Struct({ kind: Schema.Literal("post"), id: Identifier }),
);

export const RunAppMessageActionPayload = Schema.Struct({
  installId: Identifier,
  actionId: ReintersectAppKeySchema,
  target: AppMessageActionTargetSchema,
});

export const AppMessageActionFailureReasonSchema = Schema.Literal(
  "missing",
  "unavailable",
  "invalid",
  "failed",
);

export const AppMessageActionOutcomeSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("completed"),
    notice: Schema.optional(Schema.Struct({ tone: ReintersectAppToneSchema, text: Schema.String })),
    replyId: Schema.optional(Schema.String),
    blockId: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    reason: AppMessageActionFailureReasonSchema,
  }),
);

const AppInvocationRpcError = Schema.Union(AppsDisabledError, AppInvocationRejectedError);

export class AppInvocationsRPC extends RpcGroup.make(
  Rpc.make("RunAppCommand", {
    payload: RunAppCommandPayload,
    success: Schema.Struct({ invocationId: Schema.String }),
    error: AppInvocationRpcError,
  }),
  Rpc.make("RunAppMessageAction", {
    payload: RunAppMessageActionPayload,
    success: Schema.Struct({
      invocationId: Schema.String,
      outcome: Schema.optional(AppMessageActionOutcomeSchema),
    }),
    error: AppInvocationRpcError,
  }),
  Rpc.make("ShareAppInvocation", {
    payload: Schema.Struct({ invocationId: Identifier }),
    success: Schema.Struct({}),
    error: AppInvocationRpcError,
  }),
).middleware(OrgRpcMiddleware) {}
