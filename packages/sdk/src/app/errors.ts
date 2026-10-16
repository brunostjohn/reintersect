import { Schema } from "effect";

export class ReintersectAppSignatureError extends Schema.TaggedError<ReintersectAppSignatureError>()(
  "ReintersectAppSignatureError",
  {
    message: Schema.String,
    reason: Schema.Literal(
      "MissingHeaders",
      "InvalidTimestamp",
      "TimestampOutsideTolerance",
      "SignatureMismatch",
    ),
  },
) {}

export class ReintersectAppConfigurationError extends Schema.TaggedError<ReintersectAppConfigurationError>()(
  "ReintersectAppConfigurationError",
  { message: Schema.String, variable: Schema.String },
) {}

export class ReintersectAppDeliveryInvalidError extends Schema.TaggedError<ReintersectAppDeliveryInvalidError>()(
  "ReintersectAppDeliveryInvalidError",
  {
    message: Schema.String,
    reason: Schema.Literal(
      "not-json",
      "envelope",
      "data",
      "too-large",
      "unsupported-type",
      "replayed",
    ),
  },
) {}

export class ReintersectAppPieceUnknownError extends Schema.TaggedError<ReintersectAppPieceUnknownError>()(
  "ReintersectAppPieceUnknownError",
  {
    message: Schema.String,
    piece: Schema.Literal(
      "block",
      "action",
      "reference",
      "pattern",
      "search",
      "messageAction",
      "command",
    ),
    pieceName: Schema.String,
  },
) {}

export class ReintersectAppSchemaRejectedError extends Schema.TaggedError<ReintersectAppSchemaRejectedError>()(
  "ReintersectAppSchemaRejectedError",
  {
    message: Schema.String,
    target: Schema.Literal("props", "state", "args", "input", "options", "config", "env", "result"),
    issues: Schema.Array(Schema.String),
  },
) {}

export class ReintersectAppHandlerFailedError extends Schema.TaggedError<ReintersectAppHandlerFailedError>()(
  "ReintersectAppHandlerFailedError",
  {
    message: Schema.String,
    handler: Schema.String,
    cause: Schema.optional(Schema.Defect),
  },
) {}

export class ReintersectAppViewInvalidError extends Schema.TaggedError<ReintersectAppViewInvalidError>()(
  "ReintersectAppViewInvalidError",
  { message: Schema.String, blockType: Schema.String },
) {}

export class ReintersectAppInstallTokenError extends Schema.TaggedError<ReintersectAppInstallTokenError>()(
  "ReintersectAppInstallTokenError",
  {
    message: Schema.String,
    reason: Schema.Literal("Unreachable", "Rejected", "InvalidResponse"),
    status: Schema.optional(Schema.Number),
  },
) {}

export class ReintersectAppProgressMismatchError extends Schema.TaggedError<ReintersectAppProgressMismatchError>()(
  "ReintersectAppProgressMismatchError",
  {
    message: Schema.String,
    handler: Schema.String,
    field: Schema.Literal("visibility", "block"),
  },
) {}
