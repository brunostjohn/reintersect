import { Schema } from "effect";

export class McpConnectorLoadError extends Schema.TaggedError<McpConnectorLoadError>()(
  "McpConnectorLoadError",
  { connectorId: Schema.String },
) {}
