import { Rpc, RpcGroup } from "@effect/rpc";
import {
  ReintersectAppBlockTypeSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppSelectOptionSchema,
  ReintersectAppToneSchema,
} from "@reintersect/api/apps";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import {
  IntegrationBlockInstallNotFoundError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockTargetNotFoundError,
  IntegrationBlockTypeUnknownError,
} from "@reintersect/effect/services/appBlockErrors";
import {
  DispatchIntegrationBlockActionArgsSchema,
  IntegrationBlockIdArgsSchema,
} from "@reintersect/zero/mutations";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import { IntegrationBlockInsertFailedError } from "./errors";
import { IntegrationBlockPlaygroundRpcs } from "./playground";

export * from "./errors";
export * from "./playground";

const Identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const IntegrationBlockInsertTargetSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("circle"),
    circleId: Identifier,
    conversationId: Schema.optional(Identifier),
  }),
  Schema.Struct({ kind: Schema.Literal("message"), memberId: Identifier }),
);

export const InsertIntegrationBlockPayload = Schema.Struct({
  installId: Identifier,
  blockType: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
  target: IntegrationBlockInsertTargetSchema,
});

export const InsertedIntegrationBlockSchema = Schema.Struct({
  attrs: Schema.Struct({
    blockId: Schema.String,
    appId: Schema.String,
    blockType: Schema.String,
    title: Schema.String,
    summary: Schema.String,
  }),
  revision: Schema.Int,
  tree: ReintersectAppJsonObjectSchema,
});

export const IntegrationBlockDispatchOutcomeSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("completed"),
    notice: Schema.optional(Schema.Struct({ tone: ReintersectAppToneSchema, text: Schema.String })),
    fieldErrors: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
    openUrl: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    reason: Schema.Literal("stale", "closed", "forbidden", "unavailable", "uninstalled", "failed"),
  }),
);

export const SearchIntegrationBlockOptionsPayload = Schema.Struct({
  blockId: Identifier,
  revision: Schema.NonNegativeInt,
  ref: DispatchIntegrationBlockActionArgsSchema.fields.ref,
  query: Schema.String.pipe(Schema.maxLength(200)),
});

export const IntegrationBlockSearchOutcomeSchema = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("completed"),
    options: Schema.Array(ReintersectAppSelectOptionSchema),
  }),
  Schema.Struct({ status: Schema.Literal("failed") }),
);

export const IntegrationBlockInsertRejection = Schema.Union(
  AppsDisabledError,
  ConnectCircleReadOnlyError,
  IntegrationBlockTargetNotFoundError,
  IntegrationBlockInstallNotFoundError,
  IntegrationBlockTypeUnknownError,
  IntegrationBlockPropsInvalidError,
);

export class IntegrationBlocksRPC extends RpcGroup.make(
  Rpc.make("InsertIntegrationBlock", {
    payload: InsertIntegrationBlockPayload,
    success: InsertedIntegrationBlockSchema,
    error: Schema.Union(IntegrationBlockInsertRejection, IntegrationBlockInsertFailedError),
  }),
  Rpc.make("DispatchIntegrationBlockAction", {
    payload: DispatchIntegrationBlockActionArgsSchema,
    success: IntegrationBlockDispatchOutcomeSchema,
    error: AppsDisabledError,
  }),
  Rpc.make("RefreshIntegrationBlock", {
    payload: IntegrationBlockIdArgsSchema,
    success: Schema.Struct({ refreshed: Schema.Boolean }),
    error: AppsDisabledError,
  }),
  Rpc.make("SearchIntegrationBlockOptions", {
    payload: SearchIntegrationBlockOptionsPayload,
    success: IntegrationBlockSearchOutcomeSchema,
    error: AppsDisabledError,
  }),
)
  .merge(IntegrationBlockPlaygroundRpcs)
  .middleware(OrgRpcMiddleware) {}
