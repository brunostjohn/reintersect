import { Rpc, RpcGroup } from "@effect/rpc";
import {
  REINTERSECT_APP_URL_MAX_LENGTH,
  ReintersectAppBlockTypeSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppKeySchema,
  ReintersectAppReferenceKindSchema,
} from "@reintersect/api/apps";
import {
  IntegrationBlockInstallNotFoundError,
  IntegrationBlockNotFoundError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockRenderInvalidError,
  IntegrationBlockTypeUnknownError,
} from "@reintersect/effect/services/appBlockErrors";
import { IntegrationBlockIdArgsSchema } from "@reintersect/zero/mutations";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { IntegrationBlockInsertFailedError } from "./errors";

const Identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const IntegrationBlockPreviewSchema = Schema.Struct({
  blockId: Schema.String,
  revision: Schema.Int,
  summary: Schema.String,
  tree: ReintersectAppJsonObjectSchema,
  treeText: Schema.String,
  final: Schema.Boolean,
  reopenable: Schema.Boolean,
  audienceSlots: Schema.Array(
    Schema.Struct({ slot: Schema.String, tree: ReintersectAppJsonObjectSchema }),
  ),
});

export type IntegrationBlockPreview = typeof IntegrationBlockPreviewSchema.Type;

export const PreviewIntegrationBlockPayload = Schema.Struct({
  installId: Identifier,
  blockType: ReintersectAppBlockTypeSchema,
  props: ReintersectAppJsonObjectSchema,
});

export const MatchIntegrationReferenceUrlPayload = Schema.Struct({
  installId: Identifier,
  url: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(REINTERSECT_APP_URL_MAX_LENGTH)),
});

export const IntegrationReferenceUrlMatchSchema = Schema.Struct({
  kind: ReintersectAppReferenceKindSchema,
  patternId: ReintersectAppKeySchema,
  params: Schema.Record({ key: Schema.String, value: Schema.String }),
});

export const IntegrationBlockPlaygroundRpcs = RpcGroup.make(
  Rpc.make("PreviewIntegrationBlock", {
    payload: PreviewIntegrationBlockPayload,
    success: IntegrationBlockPreviewSchema,
    error: Schema.Union(
      AppsDisabledError,
      IntegrationBlockInstallNotFoundError,
      IntegrationBlockTypeUnknownError,
      IntegrationBlockPropsInvalidError,
      IntegrationBlockRenderInvalidError,
      IntegrationBlockInsertFailedError,
    ),
  }),
  Rpc.make("ReadIntegrationBlockPreview", {
    payload: IntegrationBlockIdArgsSchema,
    success: IntegrationBlockPreviewSchema,
    error: Schema.Union(AppsDisabledError, IntegrationBlockNotFoundError),
  }),
  Rpc.make("MatchIntegrationReferenceUrl", {
    payload: MatchIntegrationReferenceUrlPayload,
    success: Schema.Struct({ match: Schema.NullOr(IntegrationReferenceUrlMatchSchema) }),
    error: Schema.Union(AppsDisabledError, IntegrationBlockInstallNotFoundError),
  }),
);
