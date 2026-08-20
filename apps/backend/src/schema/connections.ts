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

export const ConnectionSchema = Schema.Struct({
  id: Schema.String,
  toolkitSlug: Schema.String,
  toolkitName: Schema.String,
  status: ConnectionStatusSchema,
  statusReason: Schema.NullOr(Schema.String),
  isDisabled: Schema.Boolean,
  createdAt: Schema.String,
});
export type Connection = Schema.Schema.Type<typeof ConnectionSchema>;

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
