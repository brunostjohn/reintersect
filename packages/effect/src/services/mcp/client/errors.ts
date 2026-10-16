import { Schema } from "effect";

const JsonObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const McpUnauthorizedReason = Schema.Literal("NotConnected", "Reauthorize", "Rejected");
export type McpUnauthorizedReason = typeof McpUnauthorizedReason.Type;

export class McpUnauthorizedError extends Schema.TaggedError<McpUnauthorizedError>()(
  "McpUnauthorizedError",
  { connectorId: Schema.String, reason: McpUnauthorizedReason },
) {}

export class McpUnsupportedProtocolVersionError extends Schema.TaggedError<McpUnsupportedProtocolVersionError>()(
  "McpUnsupportedProtocolVersionError",
  { connectorId: Schema.String },
) {}

export class McpHeaderMismatchError extends Schema.TaggedError<McpHeaderMismatchError>()(
  "McpHeaderMismatchError",
  { connectorId: Schema.String },
) {}

export class McpToolNotFoundError extends Schema.TaggedError<McpToolNotFoundError>()(
  "McpToolNotFoundError",
  { connectorId: Schema.String, tool: Schema.String },
) {}

export const McpInputRequestSchema = Schema.Struct({
  key: Schema.String,
  method: Schema.String,
  mode: Schema.optional(Schema.Literal("form", "url")),
  message: Schema.optional(Schema.String),
  requestedSchema: Schema.optional(JsonObject),
  url: Schema.optional(Schema.String),
});
export type McpInputRequest = typeof McpInputRequestSchema.Type;

export class McpInputRequiredError extends Schema.TaggedError<McpInputRequiredError>()(
  "McpInputRequiredError",
  {
    connectorId: Schema.String,
    tool: Schema.String,
    requests: Schema.Array(McpInputRequestSchema),
    requestState: Schema.optional(Schema.String),
  },
) {}

export class McpInputStorageError extends Schema.TaggedError<McpInputStorageError>()(
  "McpInputStorageError",
  { store: Schema.Literal("Redis") },
) {}

export const McpTransportFailure = Schema.Literal(
  "Unreachable",
  "Timeout",
  "Blocked",
  "TooLarge",
  "Protocol",
  "Unavailable",
);
export type McpTransportFailure = typeof McpTransportFailure.Type;

export class McpTransportError extends Schema.TaggedError<McpTransportError>()(
  "McpTransportError",
  { connectorId: Schema.String, reason: McpTransportFailure },
) {}

export class McpResponseTooLargeError extends Schema.TaggedError<McpResponseTooLargeError>()(
  "McpResponseTooLargeError",
  { limitBytes: Schema.Int },
) {}
