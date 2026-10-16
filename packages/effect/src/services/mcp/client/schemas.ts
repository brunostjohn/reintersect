import { Schema } from "effect";
import { McpInputRequestSchema, McpUnauthorizedReason } from "./errors";

export const McpJsonObjectSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const McpToolAnnotationsSchema = Schema.Struct({
  readOnlyHint: Schema.optional(Schema.Boolean),
  destructiveHint: Schema.optional(Schema.Boolean),
  idempotentHint: Schema.optional(Schema.Boolean),
  openWorldHint: Schema.optional(Schema.Boolean),
});
export type McpToolAnnotations = typeof McpToolAnnotationsSchema.Type;

export const McpToolAccessSchema = Schema.Struct({
  readOnly: Schema.Boolean,
  destructive: Schema.Boolean,
});
export type McpToolAccess = typeof McpToolAccessSchema.Type;

export const McpToolApprovalSchema = Schema.Literal("default", "always", "never");
export type McpToolApproval = typeof McpToolApprovalSchema.Type;

export const McpToolReconsentReasonSchema = Schema.Literal("new", "write", "destructive");
export type McpToolReconsentReason = typeof McpToolReconsentReasonSchema.Type;

export const McpSnapshotToolSchema = Schema.Struct({
  name: Schema.String,
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  inputSchema: McpJsonObjectSchema,
  outputSchema: Schema.optional(McpJsonObjectSchema),
  annotations: McpToolAnnotationsSchema,
  consented: Schema.NullOr(McpToolAccessSchema),
  approval: McpToolApprovalSchema,
});
export type McpSnapshotTool = typeof McpSnapshotToolSchema.Type;

export const McpToolSnapshotSchema = Schema.Array(McpSnapshotToolSchema);
export type McpToolSnapshot = typeof McpToolSnapshotSchema.Type;

export const McpToolFailureReason = Schema.Literal(
  "unavailable",
  "timeout",
  "blocked",
  "too-large",
  "protocol",
  "tool-not-found",
  "stale",
);
export type McpToolFailureReason = typeof McpToolFailureReason.Type;

export const McpToolCompletedOutput = Schema.Struct({
  status: Schema.Literal("completed"),
  isError: Schema.Boolean,
  text: Schema.String,
  truncated: Schema.Boolean,
  structuredContent: Schema.optional(Schema.Unknown),
  meta: Schema.optional(McpJsonObjectSchema),
});
export type McpToolCompletedOutput = typeof McpToolCompletedOutput.Type;

export const McpToolOutput = Schema.Union(
  McpToolCompletedOutput,
  Schema.Struct({
    status: Schema.Literal("connection-required"),
    connectorId: Schema.String,
    reason: McpUnauthorizedReason,
  }),
  Schema.Struct({
    status: Schema.Literal("scope-required"),
    connectorId: Schema.String,
    requiredScope: Schema.String,
  }),
  Schema.Struct({
    status: Schema.Literal("input-required"),
    connectorId: Schema.String,
    requests: Schema.Array(McpInputRequestSchema),
    requestState: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    connectorId: Schema.String,
    reason: McpToolFailureReason,
  }),
);
export type McpToolOutput = typeof McpToolOutput.Type;
