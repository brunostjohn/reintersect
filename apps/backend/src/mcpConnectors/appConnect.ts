import { Duration, Schema } from "effect";

export const MCP_APP_CONNECT_START_PATH = "/integrations/mcp/connect/start";

export const MCP_APP_CONNECT_COOKIE = "reintersect_mcp_connect";

const MCP_APP_CONNECT_START_TTL = Duration.minutes(2);

export const MCP_APP_CONNECT_FLOW_TTL = Duration.minutes(10);

export const AppConnectStartSchema = Schema.Struct({
  userId: Schema.String,
  memberId: Schema.String,
  organizationId: Schema.String,
  connectorId: Schema.String,
  scope: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
  toolCallId: Schema.optional(Schema.String),
});

export type AppConnectStart = typeof AppConnectStartSchema.Type;

export const mcpAppConnectStarts = {
  name: "mcp-app-connect-start",
  schema: AppConnectStartSchema,
  ttl: MCP_APP_CONNECT_START_TTL,
};

export const mcpAppConnectFlows = {
  name: "mcp-app-connect-flow",
  schema: Schema.Struct({ ...AppConnectStartSchema.fields, state: Schema.String }),
  ttl: MCP_APP_CONNECT_FLOW_TTL,
};
