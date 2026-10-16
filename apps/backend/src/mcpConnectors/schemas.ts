import { Schema } from "effect";

const MCP_CONNECTOR_URL_MAX_LENGTH = 2048;

const isConnectorUrl = (value: string) => {
  if (!URL.canParse(value)) return false;

  const url = new URL(value);

  return url.protocol === "https:" && url.hash === "" && url.username === "" && url.password === "";
};

export const McpConnectorIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

export const McpConnectorUrlSchema = Schema.Trim.pipe(
  Schema.maxLength(MCP_CONNECTOR_URL_MAX_LENGTH),
  Schema.filter(isConnectorUrl, {
    message: () => "MCP server URLs must use https without credentials or a fragment.",
  }),
);

export const McpConnectorNameSchema = Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(80));

export const McpToolNameSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const McpConnectorStatusWireSchema = Schema.Literal(
  "active",
  "awaiting-reconsent",
  "disabled",
);

export const McpConnectorRegistrationWireSchema = Schema.Literal(
  "static",
  "cimd",
  "dcr",
  "reintersect-auth",
);

export const McpToolApprovalOverrideSchema = Schema.Literal("always", "never");

export const AddMcpConnectorPayload = Schema.Struct({
  url: McpConnectorUrlSchema,
  name: Schema.optional(McpConnectorNameSchema),
  staticClient: Schema.optional(
    Schema.Struct({
      clientId: Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(512)),
      clientSecret: Schema.optional(Schema.Redacted(Schema.String.pipe(Schema.maxLength(4096)))),
    }),
  ),
});

export const McpConnectorIdPayload = Schema.Struct({ connectorId: McpConnectorIdSchema });

const McpConnectTurnIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const StartMcpConnectionPayload = Schema.Struct({
  connectorId: McpConnectorIdSchema,
  scope: Schema.optional(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512))),
  turn: Schema.optional(
    Schema.Struct({ conversationId: McpConnectTurnIdSchema, toolCallId: McpConnectTurnIdSchema }),
  ),
});

export const StartMcpConnectionSchema = Schema.Struct({ url: Schema.String });

export const UpdateMcpConnectorToolsPayload = Schema.Struct({
  connectorId: McpConnectorIdSchema,
  snapshotAt: Schema.NullOr(Schema.Date),
  allowlist: Schema.Array(McpToolNameSchema).pipe(Schema.maxItems(200)),
  approvals: Schema.Array(
    Schema.Struct({ tool: McpToolNameSchema, approval: McpToolApprovalOverrideSchema }),
  ).pipe(Schema.maxItems(200)),
});

export const SetMcpConnectorEnabledPayload = Schema.Struct({
  connectorId: McpConnectorIdSchema,
  enabled: Schema.Boolean,
});

export const McpConnectorSummarySchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slug: Schema.String,
  url: Schema.String,
  appId: Schema.NullOr(Schema.String),
  status: McpConnectorStatusWireSchema,
  registrationMode: McpConnectorRegistrationWireSchema,
  scopesSupported: Schema.Array(Schema.String),
  toolSnapshotAt: Schema.NullOr(Schema.Date),
  createdAt: Schema.Date,
});
export type McpConnectorSummary = typeof McpConnectorSummarySchema.Type;

export const McpConnectorToolSchema = Schema.Struct({
  name: Schema.String,
  title: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String),
  readOnly: Schema.Boolean,
  destructive: Schema.Boolean,
  idempotent: Schema.Boolean,
  openWorld: Schema.Boolean,
  allowed: Schema.Boolean,
  approval: Schema.Literal("default", "always", "never"),
  requiresApproval: Schema.Boolean,
  reconsent: Schema.Array(Schema.Literal("new", "write", "destructive")),
});

export const McpConnectorSnapshotSchema = Schema.Struct({
  connector: McpConnectorSummarySchema,
  era: Schema.Literal("modern", "legacy"),
  tools: Schema.Array(McpConnectorToolSchema),
});
export type McpConnectorSnapshot = typeof McpConnectorSnapshotSchema.Type;
