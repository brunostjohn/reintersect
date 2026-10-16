import { Schema } from "effect";
import { APP_DELIVERY_FAILURE_CODES } from "#services/apps/delivery/errors";

export class IntegrationReferenceBlockInvalidError extends Schema.TaggedError<IntegrationReferenceBlockInvalidError>()(
  "IntegrationReferenceBlockInvalidError",
  { reasons: Schema.Array(Schema.String) },
) {}

export class IntegrationReferenceAppNotInstalledError extends Schema.TaggedError<IntegrationReferenceAppNotInstalledError>()(
  "IntegrationReferenceAppNotInstalledError",
  { appId: Schema.String },
) {}

export class IntegrationReferenceKindUnknownError extends Schema.TaggedError<IntegrationReferenceKindUnknownError>()(
  "IntegrationReferenceKindUnknownError",
  { appId: Schema.String, kind: Schema.String },
) {}

export class IntegrationReferenceKindNotSearchableError extends Schema.TaggedError<IntegrationReferenceKindNotSearchableError>()(
  "IntegrationReferenceKindNotSearchableError",
  { appId: Schema.String, kind: Schema.String },
) {}

export class IntegrationReferenceSearchUnavailableError extends Schema.TaggedError<IntegrationReferenceSearchUnavailableError>()(
  "IntegrationReferenceSearchUnavailableError",
  { appId: Schema.String, reason: Schema.Literal(...APP_DELIVERY_FAILURE_CODES) },
) {}
