import { Schema } from "effect";

export class ConnectionUpstreamCause extends Schema.TaggedError<ConnectionUpstreamCause>()(
  "ConnectionUpstreamCause",
  {
    operation: Schema.String,
  },
) {}

export class ConnectionToolkitNotFoundCause extends Schema.TaggedError<ConnectionToolkitNotFoundCause>()(
  "ConnectionToolkitNotFoundCause",
  {
    toolkitSlug: Schema.String,
  },
) {}

export class ConnectionNotConnectableCause extends Schema.TaggedError<ConnectionNotConnectableCause>()(
  "ConnectionNotConnectableCause",
  {
    toolkitSlug: Schema.String,
    reason: Schema.String,
  },
) {}

export const ConnectionErrorCause = Schema.Union(
  ConnectionUpstreamCause,
  ConnectionToolkitNotFoundCause,
  ConnectionNotConnectableCause,
);
export type ConnectionErrorCause = Schema.Schema.Type<typeof ConnectionErrorCause>;

export class ConnectionError extends Schema.TaggedError<ConnectionError>()("ConnectionError", {
  message: Schema.String,
  cause: ConnectionErrorCause,
}) {}
