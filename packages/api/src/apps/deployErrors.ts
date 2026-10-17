import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import { openLiteral } from "./primitives";

export const REINTERSECT_APP_PATTERN_INVALID_REASONS = [
  "too-long",
  "not-absolute",
  "insecure-scheme",
  "credentials",
  "search-or-hash",
  "host-port",
  "host-wildcard",
  "host-invalid",
  "public-suffix-wildcard",
  "regex-group",
  "multiple-params",
  "optional-not-final",
  "param-name",
  "param-wildcard",
  "param-partial",
  "wildcard-not-final",
  "wildcard-partial",
  "unsupported-group",
  "literal-invalid",
  "empty-segment",
  "duplicate-param",
  "too-many-segments",
  "too-many-groups",
] as const;

export const REINTERSECT_APP_MANIFEST_INVALID_REASONS = [
  "duplicate",
  "endpoint-required",
  "endpoint-unexpected",
  "scope-undeclared",
  "too-many-patterns",
  "public-suffix-host",
  "hosting-mismatch",
  "slug-mismatch",
  "reserved-domain",
  "reserved-name",
  "env-missing",
  "schema-too-complex",
  "mcp-host-unverified",
  "command-option-choices",
  "command-option-object-kind",
  "command-option-order",
  "icon-unknown",
] as const;

export const REINTERSECT_APP_ICON_INVALID_REASONS = [
  "empty",
  "too-large",
  "unsupported-type",
] as const;

export class ReintersectAppManifestInvalidError extends Schema.TaggedError<ReintersectAppManifestInvalidError>()(
  "ReintersectAppManifestInvalidError",
  { ...commonErrorFields, reason: openLiteral(...REINTERSECT_APP_MANIFEST_INVALID_REASONS) },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppPatternInvalidError extends Schema.TaggedError<ReintersectAppPatternInvalidError>()(
  "ReintersectAppPatternInvalidError",
  {
    ...commonErrorFields,
    pattern: Schema.String,
    reason: openLiteral(...REINTERSECT_APP_PATTERN_INVALID_REASONS),
  },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppBundleInvalidError extends Schema.TaggedError<ReintersectAppBundleInvalidError>()(
  "ReintersectAppBundleInvalidError",
  { ...commonErrorFields, reason: openLiteral("empty", "too-large", "not-a-module") },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppIconInvalidError extends Schema.TaggedError<ReintersectAppIconInvalidError>()(
  "ReintersectAppIconInvalidError",
  { ...commonErrorFields, reason: openLiteral(...REINTERSECT_APP_ICON_INVALID_REASONS) },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppOidcTokenInvalidError extends Schema.TaggedError<ReintersectAppOidcTokenInvalidError>()(
  "ReintersectAppOidcTokenInvalidError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ReintersectAppOidcUntrustedError extends Schema.TaggedError<ReintersectAppOidcUntrustedError>()(
  "ReintersectAppOidcUntrustedError",
  { ...commonErrorFields, repository: Schema.String },
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ReintersectAppDeployTargetForbiddenError extends Schema.TaggedError<ReintersectAppDeployTargetForbiddenError>()(
  "ReintersectAppDeployTargetForbiddenError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ReintersectAppEnvVarNotFoundError extends Schema.TaggedError<ReintersectAppEnvVarNotFoundError>()(
  "ReintersectAppEnvVarNotFoundError",
  { ...commonErrorFields, key: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}

export class ReintersectAppEnvVarLimitError extends Schema.TaggedError<ReintersectAppEnvVarLimitError>()(
  "ReintersectAppEnvVarLimitError",
  { ...commonErrorFields, limit: Schema.Int },
  HttpApiSchema.annotations({ status: 422 }),
) {}

export class ReintersectAppOAuthInvalidClientError extends Schema.TaggedError<ReintersectAppOAuthInvalidClientError>()(
  "ReintersectAppOAuthInvalidClientError",
  {
    ...commonErrorFields,
    error: Schema.Literal("invalid_client"),
    error_description: Schema.String,
  },
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class ReintersectAppOAuthInvalidGrantError extends Schema.TaggedError<ReintersectAppOAuthInvalidGrantError>()(
  "ReintersectAppOAuthInvalidGrantError",
  {
    ...commonErrorFields,
    error: Schema.Literal("invalid_grant"),
    error_description: Schema.String,
  },
  HttpApiSchema.annotations({ status: 400 }),
) {}
