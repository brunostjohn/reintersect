import { Schema } from "effect";

export class McpConnectorDuplicateError extends Schema.TaggedError<McpConnectorDuplicateError>()(
  "McpConnectorDuplicateError",
  { connectorId: Schema.String },
) {}

export class McpConnectorSnapshotChangedError extends Schema.TaggedError<McpConnectorSnapshotChangedError>()(
  "McpConnectorSnapshotChangedError",
  { connectorId: Schema.String },
) {}

export class McpConnectorToolUnknownError extends Schema.TaggedError<McpConnectorToolUnknownError>()(
  "McpConnectorToolUnknownError",
  { connectorId: Schema.String, tools: Schema.Array(Schema.String) },
) {}

export class McpConnectorApprovalNotAllowedError extends Schema.TaggedError<McpConnectorApprovalNotAllowedError>()(
  "McpConnectorApprovalNotAllowedError",
  { connectorId: Schema.String, tools: Schema.Array(Schema.String) },
) {}

export class McpConnectorManagedByAppError extends Schema.TaggedError<McpConnectorManagedByAppError>()(
  "McpConnectorManagedByAppError",
  { connectorId: Schema.String },
) {}
