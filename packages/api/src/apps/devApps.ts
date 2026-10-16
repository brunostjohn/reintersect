import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { commonErrorFields } from "#errors/common";
import { ReintersectApiInvalidRequestError } from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectHttpUrlSchema } from "#schemas/primitives";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppVersionSchema } from "./deploy";
import {
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppManifestInvalidError,
  ReintersectAppPatternInvalidError,
} from "./deployErrors";
import { ReintersectAppNotFoundError } from "./errors";
import { ReintersectAppManifestSchema } from "./manifest";
import { ReintersectAppIdSchema, ReintersectAppInstallIdSchema } from "./primitives";

export const ReintersectAppDevSyncPayloadSchema = Schema.Struct({
  manifest: ReintersectAppManifestSchema,
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppDevSyncUrlParamsSchema = Schema.Struct({
  reveal: Schema.optional(Schema.Literal("signing-secret")),
});

export const ReintersectAppDevAppSchema = Schema.Struct({
  appId: ReintersectAppIdSchema,
  slug: Schema.String,
  clientId: Schema.String,
  devInstallId: ReintersectAppInstallIdSchema,
  signingSecret: Schema.optional(Schema.Redacted(Schema.String)),
  version: ReintersectAppVersionSchema,
  playgroundUrl: ReintersectHttpUrlSchema,
  created: Schema.Boolean,
});

export class ReintersectAppsUnavailableError extends Schema.TaggedError<ReintersectAppsUnavailableError>()(
  "ReintersectAppsUnavailableError",
  commonErrorFields,
  HttpApiSchema.annotations({ status: 403 }),
) {}

export class ReintersectAppDevSlugUnavailableError extends Schema.TaggedError<ReintersectAppDevSlugUnavailableError>()(
  "ReintersectAppDevSlugUnavailableError",
  { ...commonErrorFields, slug: Schema.String },
  HttpApiSchema.annotations({ status: 409 }),
) {}

export const ReintersectAppDevSyncError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
  ReintersectAppNotFoundError,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppManifestInvalidError,
  ReintersectAppPatternInvalidError,
  ReintersectAppsUnavailableError,
  ReintersectAppDevSlugUnavailableError,
);
