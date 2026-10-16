import { Schema } from "effect";

export const McpOAuthDiscoveryFailure = Schema.Literal(
  "ProtectedResourceMetadataMissing",
  "AuthorizationServerMissing",
  "AuthorizationServerMetadataMissing",
  "AuthorizationServerChanged",
  "ResourceMismatch",
  "IssuerMismatch",
  "PkceUnsupported",
  "AuthorizationCodeUnsupported",
  "InsecureEndpoint",
  "BlockedAddress",
);
export type McpOAuthDiscoveryFailure = typeof McpOAuthDiscoveryFailure.Type;

export class McpOAuthDiscoveryError extends Schema.TaggedError<McpOAuthDiscoveryError>()(
  "McpOAuthDiscoveryError",
  { reason: McpOAuthDiscoveryFailure },
) {}

export class McpConnectorNotFoundError extends Schema.TaggedError<McpConnectorNotFoundError>()(
  "McpConnectorNotFoundError",
  { connectorId: Schema.String },
) {}

export class McpConnectorUnavailableError extends Schema.TaggedError<McpConnectorUnavailableError>()(
  "McpConnectorUnavailableError",
  { connectorId: Schema.String, reason: Schema.Literal("Disabled", "NotInstalled") },
) {}

export class McpConnectionNotFoundError extends Schema.TaggedError<McpConnectionNotFoundError>()(
  "McpConnectionNotFoundError",
  { connectionId: Schema.String },
) {}

export const McpOAuthRegistrationFailure = Schema.Literal(
  "Unsupported",
  "StaticClientMissing",
  "Rejected",
  "Unreachable",
  "Unreadable",
  "Replaced",
);
export type McpOAuthRegistrationFailure = typeof McpOAuthRegistrationFailure.Type;

export class McpOAuthRegistrationError extends Schema.TaggedError<McpOAuthRegistrationError>()(
  "McpOAuthRegistrationError",
  { reason: McpOAuthRegistrationFailure },
) {}

export class McpOAuthStateInvalidError extends Schema.TaggedError<McpOAuthStateInvalidError>()(
  "McpOAuthStateInvalidError",
  {},
) {}

export class McpOAuthSessionMismatchError extends Schema.TaggedError<McpOAuthSessionMismatchError>()(
  "McpOAuthSessionMismatchError",
  {},
) {}

export class McpOAuthIssuerMismatchError extends Schema.TaggedError<McpOAuthIssuerMismatchError>()(
  "McpOAuthIssuerMismatchError",
  {},
) {}

export class McpOAuthAuthorizationDeniedError extends Schema.TaggedError<McpOAuthAuthorizationDeniedError>()(
  "McpOAuthAuthorizationDeniedError",
  { reason: Schema.Literal("AccessDenied", "Rejected") },
) {}

export class McpOAuthExchangeError extends Schema.TaggedError<McpOAuthExchangeError>()(
  "McpOAuthExchangeError",
  { reason: Schema.Literal("Rejected", "Unreachable", "UnsupportedTokenType") },
) {}

export const McpConnectionReauthorizationReason = Schema.Literal(
  "RefreshRejected",
  "NoRefreshToken",
  "ResourceChanged",
  "CredentialUnreadable",
);
export type McpConnectionReauthorizationReason = typeof McpConnectionReauthorizationReason.Type;

export class McpConnectionReauthorizationRequiredError extends Schema.TaggedError<McpConnectionReauthorizationRequiredError>()(
  "McpConnectionReauthorizationRequiredError",
  { connectionId: Schema.String, reason: McpConnectionReauthorizationReason },
) {}

export class McpOAuthRefreshUnavailableError extends Schema.TaggedError<McpOAuthRefreshUnavailableError>()(
  "McpOAuthRefreshUnavailableError",
  { connectionId: Schema.String },
) {}

export class McpOAuthRefreshContendedError extends Schema.TaggedError<McpOAuthRefreshContendedError>()(
  "McpOAuthRefreshContendedError",
  { connectionId: Schema.String },
) {}

export class McpInsufficientScopeError extends Schema.TaggedError<McpInsufficientScopeError>()(
  "McpInsufficientScopeError",
  { connectorId: Schema.String, requiredScope: Schema.String },
) {}

export class McpOAuthStorageError extends Schema.TaggedError<McpOAuthStorageError>()(
  "McpOAuthStorageError",
  { store: Schema.Literal("Database", "Redis", "Encryption") },
) {}

export class McpOAuthClientConfigurationError extends Schema.TaggedError<McpOAuthClientConfigurationError>()(
  "McpOAuthClientConfigurationError",
  { reason: Schema.Literal("Missing", "Malformed") },
) {}
