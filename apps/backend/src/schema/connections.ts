import { Schema } from "effect";

export const ConnectionStatusSchema = Schema.Literal(
  "INITIALIZING",
  "INITIATED",
  "ACTIVE",
  "FAILED",
  "EXPIRED",
  "INACTIVE",
  "REVOKED",
);
export type ConnectionStatus = Schema.Schema.Type<typeof ConnectionStatusSchema>;

export const ConnectionScopeSchema = Schema.Literal("member", "workspace");
export type ConnectionScope = Schema.Schema.Type<typeof ConnectionScopeSchema>;

export const ConnectionSchema = Schema.Struct({
  id: Schema.String,
  toolkitSlug: Schema.String,
  toolkitName: Schema.String,
  status: ConnectionStatusSchema,
  statusReason: Schema.NullOr(Schema.String),
  isDisabled: Schema.Boolean,
  createdAt: Schema.String,
  scope: Schema.optional(ConnectionScopeSchema),
});
export type Connection = Schema.Schema.Type<typeof ConnectionSchema>;

export const BeginConnectionPayloadSchema = Schema.Struct({
  toolkitSlug: Schema.String,
  scope: Schema.optional(ConnectionScopeSchema),
});
export type BeginConnectionPayload = Schema.Schema.Type<typeof BeginConnectionPayloadSchema>;

export const ToolkitSummarySchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
});
export type ToolkitSummary = Schema.Schema.Type<typeof ToolkitSummarySchema>;

export const ToolkitDetailsSchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
});
