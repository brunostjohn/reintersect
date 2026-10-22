import type { Option, Redacted } from "effect";
import type { AuthorizationServerSnapshot, McpClientMode } from "./schemas";

export interface McpOAuthClientKey {
  readonly kid: string;
  readonly privateKey: CryptoKey;
  readonly publicJwk: {
    readonly kty: "EC";
    readonly crv: "P-256";
    readonly alg: "ES256";
    readonly use: "sig";
    readonly kid: string;
    readonly x: string;
    readonly y: string;
  };
}

export interface McpOAuthClientEndpoints {
  readonly clientMetadataUrl: string;
  readonly jwksUrl: string;
  readonly redirectUri: string;
}

export interface McpAuthorizationDiscovery {
  readonly authorizationServerUrl: string;
  readonly authorizationServer: AuthorizationServerSnapshot;
  readonly resource: string;
  readonly scopesSupported: ReadonlyArray<string>;
}

export interface McpAuthorizationInspection {
  readonly issuer: string;
  readonly resource: string;
  readonly scopesSupported: ReadonlyArray<string>;
  readonly registrationMode: Option.Option<Exclude<McpClientMode, "Static">>;
}

export interface BeginMcpConnectOptions {
  readonly connectorId: string;
  readonly memberId: string;
  readonly userId: string;
  readonly organizationId: string;
  readonly scope?: string;
  readonly conversationId?: string;
  readonly toolCallId?: string;
  readonly returnTo?: string;
}

export interface CompleteMcpConnectOptions {
  readonly userId: string;
  readonly state: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly iss: Option.Option<string>;
  readonly error: Option.Option<string>;
}

export interface McpConnectCompleted {
  readonly connectionId: string;
  readonly connectorId: string;
  readonly memberId: string;
  readonly conversationId: Option.Option<string>;
  readonly toolCallId: Option.Option<string>;
  readonly returnTo: Option.Option<string>;
}

export interface SealStaticClientSecretOptions {
  readonly connectorId: string;
  readonly clientSecret: Redacted.Redacted<string>;
}

export interface McpConnectionKey {
  readonly connectorId: string;
  readonly memberId: string;
}

export interface ResealMcpConnectionCredentialOptions extends McpConnectionKey {
  readonly envelope: string;
}

export interface ResealMcpConnectorClientSecretOptions {
  readonly connectorId: string;
  readonly envelope: string;
}

export interface ResealMcpRegistrationClientSecretOptions {
  readonly issuer: string;
  readonly clientId: string;
  readonly envelope: string;
}

export interface McpAccessToken {
  readonly connectionId: string;
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Option.Option<Date>;
  readonly scopes: ReadonlyArray<string>;
}

export interface RefreshMcpConnectionOptions {
  readonly connectionId: string;
  readonly rejectedToken?: string;
}
