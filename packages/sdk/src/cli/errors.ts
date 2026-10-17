import { Schema } from "effect";

export class CliSignedOutError extends Schema.TaggedError<CliSignedOutError>()(
  "CliSignedOutError",
  { baseUrl: Schema.String, signedInTo: Schema.optional(Schema.String) },
) {}

export class CliSessionRejectedError extends Schema.TaggedError<CliSessionRejectedError>()(
  "CliSessionRejectedError",
  { detail: Schema.String },
) {}

export class CliCredentialsError extends Schema.TaggedError<CliCredentialsError>()(
  "CliCredentialsError",
  { path: Schema.String, operation: Schema.Literal("read", "write", "remove") },
) {}

export class CliMissingDependencyError extends Schema.TaggedError<CliMissingDependencyError>()(
  "CliMissingDependencyError",
  { packageName: Schema.String },
) {}

export class CliRuntimeUnsupportedError extends Schema.TaggedError<CliRuntimeUnsupportedError>()(
  "CliRuntimeUnsupportedError",
  { feature: Schema.String },
) {}

export class CliEntryNotFoundError extends Schema.TaggedError<CliEntryNotFoundError>()(
  "CliEntryNotFoundError",
  { candidates: Schema.Array(Schema.String) },
) {}

export class CliBuildFailedError extends Schema.TaggedError<CliBuildFailedError>()(
  "CliBuildFailedError",
  { messages: Schema.Array(Schema.String) },
) {}

export class CliAppExportError extends Schema.TaggedError<CliAppExportError>()(
  "CliAppExportError",
  { file: Schema.String },
) {}

export class CliAppLoadError extends Schema.TaggedError<CliAppLoadError>()("CliAppLoadError", {
  file: Schema.String,
  detail: Schema.String,
}) {}

export class CliAppIconError extends Schema.TaggedError<CliAppIconError>()("CliAppIconError", {
  file: Schema.String,
  reason: Schema.Literal("missing", "empty", "too-large", "unsupported-type"),
}) {}

export class CliAppIdMissingError extends Schema.TaggedError<CliAppIdMissingError>()(
  "CliAppIdMissingError",
  {},
) {}

export class CliRequestFailedError extends Schema.TaggedError<CliRequestFailedError>()(
  "CliRequestFailedError",
  { tag: Schema.String, detail: Schema.String },
) {}

export class CliNetworkError extends Schema.TaggedError<CliNetworkError>()("CliNetworkError", {
  url: Schema.String,
}) {}

export class CliUnexpectedResponseError extends Schema.TaggedError<CliUnexpectedResponseError>()(
  "CliUnexpectedResponseError",
  { status: Schema.optional(Schema.Int) },
) {}

export class CliLoginExpiredError extends Schema.TaggedError<CliLoginExpiredError>()(
  "CliLoginExpiredError",
  {},
) {}

export class CliLoginDeniedError extends Schema.TaggedError<CliLoginDeniedError>()(
  "CliLoginDeniedError",
  {},
) {}

export class CliInputError extends Schema.TaggedError<CliInputError>()("CliInputError", {
  detail: Schema.String,
}) {}

export class CliRelayStoppedError extends Schema.TaggedError<CliRelayStoppedError>()(
  "CliRelayStoppedError",
  { reason: Schema.Literal("superseded", "protocol", "frameTooLarge", "unreachable") },
) {}

export class CliLocalAppError extends Schema.TaggedError<CliLocalAppError>()("CliLocalAppError", {
  detail: Schema.String,
}) {}

export class RelayDisconnected extends Schema.TaggedError<RelayDisconnected>()(
  "RelayDisconnected",
  {
    action: Schema.Literal("reconnect", "resync", "stop"),
    reason: Schema.optional(Schema.Literal("superseded", "protocol", "frameTooLarge")),
  },
) {}

export class CliCheckFailedError extends Schema.TaggedError<CliCheckFailedError>()(
  "CliCheckFailedError",
  { errors: Schema.Int },
) {}
