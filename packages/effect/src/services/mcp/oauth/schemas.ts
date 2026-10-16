import { Schema } from "effect";

const Strings = Schema.mutable(Schema.Array(Schema.String));

export const AuthorizationServerSnapshotSchema = Schema.Struct({
  issuer: Schema.String,
  authorization_endpoint: Schema.String,
  token_endpoint: Schema.String,
  response_types_supported: Strings,
  code_challenge_methods_supported: Schema.optional(Strings),
  token_endpoint_auth_methods_supported: Schema.optional(Strings),
  authorization_response_iss_parameter_supported: Schema.optional(Schema.Boolean),
  scopes_supported: Schema.optional(Strings),
  registration_endpoint: Schema.optional(Schema.String),
  client_id_metadata_document_supported: Schema.optional(Schema.Boolean),
});
export type AuthorizationServerSnapshot = typeof AuthorizationServerSnapshotSchema.Type;

const McpClientModeSchema = Schema.Literal("Static", "Cimd", "Dcr");
export type McpClientMode = typeof McpClientModeSchema.Type;

export const McpClientRefSchema = Schema.Struct({
  mode: McpClientModeSchema,
  clientId: Schema.String,
});

const McpAuthorizationTargetSchema = Schema.Struct({
  authorizationServerUrl: Schema.String,
  authorizationServer: AuthorizationServerSnapshotSchema,
  resource: Schema.String,
  client: McpClientRefSchema,
});
export type McpAuthorizationTarget = typeof McpAuthorizationTargetSchema.Type;

const PendingConnectSchema = Schema.Struct({
  ...McpAuthorizationTargetSchema.fields,
  memberId: Schema.String,
  userId: Schema.String,
  organizationId: Schema.String,
  connectorId: Schema.String,
  connectorKind: Schema.Literal("app", "custom"),
  codeVerifier: Schema.String,
  requestedScope: Schema.optional(Schema.String),
  reconnect: Schema.Boolean,
  scopeWidened: Schema.Boolean,
  conversationId: Schema.optional(Schema.String),
  toolCallId: Schema.optional(Schema.String),
  returnTo: Schema.optional(Schema.String),
});
export type PendingConnect = typeof PendingConnectSchema.Type;

export const PendingConnectJson = Schema.parseJson(PendingConnectSchema);

const McpOAuthCredentialSchema = Schema.Struct({
  ...McpAuthorizationTargetSchema.fields,
  accessToken: Schema.String,
  tokenType: Schema.String,
  refreshToken: Schema.optional(Schema.String),
  expiresAt: Schema.optional(Schema.Number),
  scope: Schema.optional(Schema.String),
});
export type McpOAuthCredential = typeof McpOAuthCredentialSchema.Type;

export const McpOAuthCredentialJson = Schema.parseJson(McpOAuthCredentialSchema);
