import {
  isReservedAppName,
  ReintersectAppDomainSchema,
  ReintersectAppEnvKeySchema,
  ReintersectAppHttpsUrlSchema,
} from "@reintersect/api/apps";
import { Array, Schema } from "effect";

export { isReservedAppName } from "@reintersect/api/apps";

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const utf8 = new TextEncoder();

export const APP_REDIRECT_URIS_MAX = 10;
export const APP_ENV_VAR_VALUE_MAX_BYTES = 5 * 1024;

const isAllowedRedirectUri = (value: string) => {
  if (!URL.canParse(value)) return false;

  const url = new URL(value);

  if (url.hash !== "" || url.username !== "" || url.password !== "") return false;

  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && Array.contains(LOOPBACK_HOSTS, url.hostname))
  );
};

export const AppIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));
export const AppSlugSchema = Schema.String.pipe(
  Schema.pattern(/^(?!xn--)[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/),
);
export const AppNameSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(80),
  Schema.filter((name) => !isReservedAppName(name), {
    message: () => "This name is reserved.",
  }),
);
export const AppDescriptionSchema = Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(500));
export const AppHostingSchema = Schema.Literal("self", "reintersect");
export const AppDistributionSchema = Schema.Literal("private", "link");
export const AppEnvironmentSchema = Schema.Literal("preview", "production");
export const AppEnvVarValueSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.filter((value) => utf8.encode(value).length <= APP_ENV_VAR_VALUE_MAX_BYTES, {
    message: () => `Values are limited to ${APP_ENV_VAR_VALUE_MAX_BYTES} bytes.`,
  }),
  Schema.filter((value) => !value.includes("\0"), {
    message: () => "Values cannot contain NUL bytes.",
  }),
);
export const AppDomainInputSchema = Schema.compose(Schema.Lowercase, ReintersectAppDomainSchema);
export const AppRedirectUriSchema = Schema.String.pipe(
  Schema.maxLength(2048),
  Schema.filter(isAllowedRedirectUri, {
    message: () => "Redirect URIs must use https, or http on a loopback host, without a fragment.",
  }),
);
export const AppGithubRepositorySchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/),
);
export const AppGithubRefSchema = Schema.String.pipe(
  Schema.pattern(/^refs\/(?:heads|tags)\/[^\s]{1,240}$/),
);
export const AppGithubEnvironmentSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(255),
);

export const AppRuntimeWarningSchema = Schema.Literal("RedeployFailed", "TeardownFailed");
export type AppRuntimeWarning = typeof AppRuntimeWarningSchema.Type;

export const AppSummarySchema = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.NullOr(Schema.String),
  hosting: AppHostingSchema,
  distribution: AppDistributionSchema,
  endpointUrl: Schema.NullOr(Schema.String),
  clientId: Schema.String,
  redirectUris: Schema.Array(Schema.String),
  ownerMemberId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
  archivedAt: Schema.NullOr(Schema.Date),
});

export const ArchivedAppSchema = Schema.Struct({
  ...AppSummarySchema.fields,
  runtimeWarning: Schema.optional(AppRuntimeWarningSchema),
});

export const CreatedAppSchema = Schema.Struct({
  app: AppSummarySchema,
  clientSecret: Schema.Redacted(Schema.String),
  signingSecret: Schema.Redacted(Schema.String),
});

export const AppClientSecretSchema = Schema.Struct({
  clientId: Schema.String,
  clientSecret: Schema.Redacted(Schema.String),
});

export const AppSigningSecretSchema = Schema.Struct({
  signingSecret: Schema.Redacted(Schema.String),
  previousExpiresAt: Schema.Date,
  runtimeWarning: Schema.optional(AppRuntimeWarningSchema),
});

export const AppEnvVarSchema = Schema.Struct({
  environment: AppEnvironmentSchema,
  key: Schema.String,
  secret: Schema.Boolean,
  value: Schema.NullOr(Schema.String),
  updatedAt: Schema.Date,
});

export const SavedAppEnvVarSchema = Schema.Struct({
  ...AppEnvVarSchema.fields,
  runtimeWarning: Schema.optional(AppRuntimeWarningSchema),
});

export const AppDomainSchema = Schema.Struct({
  id: Schema.String,
  domain: Schema.String,
  verifiedAt: Schema.NullOr(Schema.Date),
  lastCheckedAt: Schema.NullOr(Schema.Date),
  challenge: Schema.Struct({ name: Schema.String, value: Schema.String }),
});

export const AppGithubTrustSchema = Schema.Struct({
  id: Schema.String,
  repository: Schema.String,
  repositoryId: Schema.String,
  ref: Schema.NullOr(Schema.String),
  environment: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
});

export const AppIdPayload = Schema.Struct({ appId: AppIdSchema });

export const CreateAppPayload = Schema.Struct({
  name: AppNameSchema,
  slug: AppSlugSchema,
  description: Schema.optional(AppDescriptionSchema),
  hosting: AppHostingSchema,
  distribution: Schema.optional(AppDistributionSchema),
  endpointUrl: Schema.optional(ReintersectAppHttpsUrlSchema),
});

export const UpdateAppPayload = Schema.Struct({
  appId: AppIdSchema,
  name: Schema.optional(AppNameSchema),
  description: Schema.optional(Schema.NullOr(AppDescriptionSchema)),
  distribution: Schema.optional(AppDistributionSchema),
  endpointUrl: Schema.optional(Schema.NullOr(ReintersectAppHttpsUrlSchema)),
});

export const SetAppRedirectUrisPayload = Schema.Struct({
  appId: AppIdSchema,
  redirectUris: Schema.Array(AppRedirectUriSchema).pipe(Schema.maxItems(APP_REDIRECT_URIS_MAX)),
});

export const AppEnvVarKeyPayload = Schema.Struct({
  appId: AppIdSchema,
  environment: AppEnvironmentSchema,
  key: ReintersectAppEnvKeySchema,
});

export const SetAppEnvVarPayload = Schema.Struct({
  ...AppEnvVarKeyPayload.fields,
  value: Schema.Redacted(AppEnvVarValueSchema),
  secret: Schema.Boolean,
});

export const AddAppDomainPayload = Schema.Struct({
  appId: AppIdSchema,
  domain: AppDomainInputSchema,
});

export const AppDomainPayload = Schema.Struct({
  appId: AppIdSchema,
  domainId: AppIdSchema,
});

export const AddAppGithubTrustPayload = Schema.Struct({
  appId: AppIdSchema,
  repository: AppGithubRepositorySchema,
  ref: Schema.optional(AppGithubRefSchema),
  environment: Schema.optional(AppGithubEnvironmentSchema),
  confirmPublic: Schema.optional(Schema.Boolean),
});

export const AppGithubTrustPayload = Schema.Struct({
  appId: AppIdSchema,
  trustId: AppIdSchema,
});
