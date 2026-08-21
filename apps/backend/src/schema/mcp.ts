import { Schema } from "effect";
import { DateOrDateString } from "#schema/date";

export const McpConnectionStatusSchema = Schema.Literal("connected", "expired");
export type McpConnectionStatus = Schema.Schema.Type<typeof McpConnectionStatusSchema>;

export const McpConnectionSchema = Schema.Struct({
  clientId: Schema.String,
  name: Schema.String,
  icon: Schema.NullOr(Schema.String),
  clientName: Schema.NullOr(Schema.String),
  clientVersion: Schema.NullOr(Schema.String),
  connectedAt: DateOrDateString,
  lastUsedAt: Schema.NullOr(DateOrDateString),
  status: McpConnectionStatusSchema,
});
export type McpConnection = Schema.Schema.Type<typeof McpConnectionSchema>;
