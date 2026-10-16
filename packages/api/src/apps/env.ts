import { Schema } from "effect";
import { ReintersectDateSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppReleaseTargetSchema } from "./deploy";
import { openLiteral, ReintersectAppEnvKeySchema, ReintersectAppIdSchema } from "./primitives";

export const REINTERSECT_APP_ENV_VALUE_MAX_BYTES = 5 * 1024;

const utf8 = new TextEncoder();

const target = openLiteral("preview", "production");

const runtimeWarning = Schema.NullOr(openLiteral("redeploy-failed"));

export const ReintersectAppEnvValueSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.filter((value) => utf8.encode(value).length <= REINTERSECT_APP_ENV_VALUE_MAX_BYTES, {
    message: () => `Expected at most ${REINTERSECT_APP_ENV_VALUE_MAX_BYTES} bytes`,
  }),
  Schema.filter((value) => !value.includes("\0"), { message: () => "Expected no NUL bytes" }),
);

export const ReintersectAppEnvListUrlParamsSchema = Schema.Struct({
  target: Schema.optional(ReintersectAppReleaseTargetSchema),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppEnvVarPathSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
  target: ReintersectAppReleaseTargetSchema,
  key: ReintersectAppEnvKeySchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppSetEnvVarPayloadSchema = Schema.Struct({
  value: Schema.Redacted(ReintersectAppEnvValueSchema),
  secret: Schema.Boolean,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppEnvVarSchema = Schema.Struct({
  key: Schema.String,
  target,
  secret: Schema.Boolean,
  updatedAt: ReintersectDateSchema,
});

export const ReintersectAppEnvVarListSchema = Schema.Struct({
  items: Schema.Array(ReintersectAppEnvVarSchema),
});

export const ReintersectAppSavedEnvVarSchema = Schema.Struct({
  ...ReintersectAppEnvVarSchema.fields,
  runtimeWarning,
});

export const ReintersectAppRemovedEnvVarSchema = Schema.Struct({
  key: Schema.String,
  target,
  runtimeWarning,
});
