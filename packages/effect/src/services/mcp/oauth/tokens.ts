import type { OAuthTokens } from "@modelcontextprotocol/client";
import type { McpAuthorizationTarget, McpOAuthCredential } from "./schemas";
import { Duration, Option } from "effect";
import { MCP_OAUTH_BEARER_TOKEN_TYPE, MCP_OAUTH_REFRESH_HORIZON } from "./constants";

export interface CredentialFromTokensOptions {
  readonly target: McpAuthorizationTarget;
  readonly tokens: OAuthTokens;
  readonly now: number;
  readonly previousRefreshToken?: string;
  readonly previousScope?: string;
}

export const credentialFromTokens = ({
  target,
  tokens,
  now,
  previousRefreshToken,
  previousScope,
}: CredentialFromTokensOptions) => ({
  authorizationServerUrl: target.authorizationServerUrl,
  authorizationServer: target.authorizationServer,
  resource: target.resource,
  client: target.client,
  accessToken: tokens.access_token,
  tokenType: tokens.token_type,
  refreshToken: tokens.refresh_token ?? previousRefreshToken,
  expiresAt: Option.fromNullable(tokens.expires_in).pipe(
    Option.map((seconds) => now + seconds * 1000),
    Option.getOrUndefined,
  ),
  scope: tokens.scope ?? previousScope,
});

export const isBearerToken = (tokens: OAuthTokens) =>
  tokens.token_type.toLowerCase() === MCP_OAUTH_BEARER_TOKEN_TYPE;

export const isStaleCredential = (credential: McpOAuthCredential, now: number) =>
  credential.expiresAt !== undefined &&
  credential.expiresAt - now <= Duration.toMillis(MCP_OAUTH_REFRESH_HORIZON);

export interface CredentialSettledOptions {
  readonly credential: McpOAuthCredential;
  readonly rejectedToken: string | undefined;
  readonly now: number;
}

export const isCredentialSettled = ({
  credential,
  rejectedToken,
  now,
}: CredentialSettledOptions) =>
  rejectedToken === undefined
    ? !isStaleCredential(credential, now)
    : credential.accessToken !== rejectedToken;
