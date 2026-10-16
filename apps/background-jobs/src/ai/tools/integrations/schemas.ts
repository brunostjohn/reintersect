import { IntegrationBlockAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { BlockUiEnvelopeSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { Schema } from "effect";

const JsonObjectSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const IntegrationInsertFailureReason = Schema.Literal(
  "invalid-props",
  "circle-not-found",
  "read-only-circle",
  "limit-reached",
  "unavailable",
  "failed",
);

export type IntegrationInsertFailureReason = typeof IntegrationInsertFailureReason.Type;

export const IntegrationInsertOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("inserted"),
    block: IntegrationBlockAttrsSchema,
    revision: Schema.Number,
    circleId: Schema.optional(Schema.String),
    tree: BlockUiEnvelopeSchema,
    text: Schema.String,
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    reason: IntegrationInsertFailureReason,
    issues: Schema.optional(Schema.Array(Schema.String)),
  }),
);

export type IntegrationInsertOutput = typeof IntegrationInsertOutput.Type;

export const IntegrationActionFailureReason = Schema.Literal(
  "not-found",
  "not-offered",
  "ambiguous",
  "invalid-input",
  "forbidden",
  "closed",
  "stale",
  "unavailable",
  "failed",
);

export type IntegrationActionFailureReason = typeof IntegrationActionFailureReason.Type;

export const IntegrationActionOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("completed"),
    blockId: Schema.String,
    notice: Schema.optional(Schema.Struct({ tone: Schema.String, text: Schema.String })),
    fieldErrors: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
    openUrl: Schema.optional(Schema.String),
    text: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    blockId: Schema.String,
    reason: IntegrationActionFailureReason,
    offered: Schema.optional(Schema.Array(JsonObjectSchema)),
  }),
);

export type IntegrationActionOutput = typeof IntegrationActionOutput.Type;

const McpInputFieldsRequest = Schema.Struct({
  key: Schema.String,
  method: Schema.String,
  mode: Schema.optional(Schema.Literal("form")),
  message: Schema.optional(Schema.String),
  requestedSchema: Schema.optional(JsonObjectSchema),
});

export type McpInputFieldsRequest = typeof McpInputFieldsRequest.Type;

export const McpInputRequestedOutput = Schema.Struct({
  status: Schema.Literal("input-requested"),
  requestId: Schema.String,
  connectorId: Schema.String,
  connectorName: Schema.String,
  toolTitle: Schema.String,
  memberId: Schema.String,
  requests: Schema.Array(McpInputFieldsRequest),
  expiresAt: Schema.Number,
});

export type McpInputRequestedOutput = typeof McpInputRequestedOutput.Type;
