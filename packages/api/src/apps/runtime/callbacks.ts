import { Schema } from "effect";
import { ReintersectAppRuntimeIdSchema } from "./target";

export const REINTERSECT_APP_RUNTIME_CALLBACK_PREFIX = "/internal/apps";

export const REINTERSECT_APP_RUNTIME_CALLBACK_MAX_BYTES = 8 * 1024 * 1024;

export const REINTERSECT_APP_RUNTIME_CREDENTIAL_TTL_SECONDS = 60;

export const REINTERSECT_APP_HOSTED_ENV = "REINTERSECT_HOSTED";

export const REINTERSECT_APP_HOSTED_ENV_VALUE = "1";

export const ReintersectAppRuntimeCallbackEndpointSchema = Schema.Literal(
  "egress-credentials",
  "logs",
  "inbound-target",
  "preview-env",
  "version-env",
);
export type ReintersectAppRuntimeCallbackEndpoint =
  typeof ReintersectAppRuntimeCallbackEndpointSchema.Type;

const StringRecordSchema = Schema.Record({ key: Schema.String, value: Schema.String });

export const ReintersectAppEgressCredentialsRequestSchema = Schema.Struct({
  installId: Schema.NullOr(ReintersectAppRuntimeIdSchema),
  appId: ReintersectAppRuntimeIdSchema,
  versionId: ReintersectAppRuntimeIdSchema,
  host: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(253)),
  requestedInstallId: Schema.optional(ReintersectAppRuntimeIdSchema),
});
export type ReintersectAppEgressCredentialsRequest =
  typeof ReintersectAppEgressCredentialsRequestSchema.Type;

export const ReintersectAppEgressCredentialsSchema = Schema.Struct({
  headers: StringRecordSchema,
  ttlSeconds: Schema.Number.pipe(Schema.int(), Schema.nonNegative()),
});
export type ReintersectAppEgressCredentials = typeof ReintersectAppEgressCredentialsSchema.Type;

export const ReintersectAppPreviewEnvRequestSchema = Schema.Struct({
  previewId: ReintersectAppRuntimeIdSchema,
  appId: ReintersectAppRuntimeIdSchema,
  installId: ReintersectAppRuntimeIdSchema,
});
export type ReintersectAppPreviewEnvRequest = typeof ReintersectAppPreviewEnvRequestSchema.Type;

export const ReintersectAppVersionEnvRequestSchema = Schema.Struct({
  appId: ReintersectAppRuntimeIdSchema,
  versionId: ReintersectAppRuntimeIdSchema,
  installId: Schema.NullOr(ReintersectAppRuntimeIdSchema),
});
export type ReintersectAppVersionEnvRequest = typeof ReintersectAppVersionEnvRequestSchema.Type;

export const ReintersectAppRuntimeEnvSchema = Schema.Struct({ env: StringRecordSchema });
export type ReintersectAppRuntimeEnv = typeof ReintersectAppRuntimeEnvSchema.Type;
