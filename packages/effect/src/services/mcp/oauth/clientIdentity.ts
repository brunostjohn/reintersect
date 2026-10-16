import type { OAuthClientMetadata } from "@modelcontextprotocol/client";
import type { McpOAuthClientEndpoints, McpOAuthClientKey } from "./types";
import { Effect } from "effect";
import { backendUrl } from "#utils/appUrl";
import { configuredClientKey, signClientAssertion } from "./clientKey";
import {
  MCP_OAUTH_CALLBACK_PATH,
  MCP_OAUTH_CLIENT_METADATA_PATH,
  MCP_OAUTH_CLIENT_NAME,
  MCP_OAUTH_CODE_RESPONSE_TYPE,
  MCP_OAUTH_JWKS_PATH,
} from "./constants";

const GRANT_TYPES = ["authorization_code", "refresh_token"];

export const clientEndpointsFor = (baseUrl: string) => ({
  clientMetadataUrl: new URL(MCP_OAUTH_CLIENT_METADATA_PATH, baseUrl).href,
  jwksUrl: new URL(MCP_OAUTH_JWKS_PATH, baseUrl).href,
  redirectUri: new URL(MCP_OAUTH_CALLBACK_PATH, baseUrl).href,
});

const clientMetadataDocument = (endpoints: McpOAuthClientEndpoints) => ({
  client_id: endpoints.clientMetadataUrl,
  client_name: MCP_OAUTH_CLIENT_NAME,
  redirect_uris: [endpoints.redirectUri],
  grant_types: GRANT_TYPES,
  response_types: [MCP_OAUTH_CODE_RESPONSE_TYPE],
  application_type: "web",
  token_endpoint_auth_method: "private_key_jwt",
  token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
  token_endpoint_auth_signing_alg: "ES256",
  jwks_uri: endpoints.jwksUrl,
});

const dynamicRegistrationMetadata = (
  endpoints: McpOAuthClientEndpoints,
  tokenEndpointAuthMethod: string,
): OAuthClientMetadata => ({
  client_name: MCP_OAUTH_CLIENT_NAME,
  redirect_uris: [endpoints.redirectUri],
  grant_types: GRANT_TYPES,
  response_types: [MCP_OAUTH_CODE_RESPONSE_TYPE],
  application_type: "web",
  token_endpoint_auth_method: tokenEndpointAuthMethod,
});

export const makeMcpOAuthClientIdentity = (
  endpoints: McpOAuthClientEndpoints,
  key: McpOAuthClientKey,
) => ({
  ...endpoints,
  metadataDocument: clientMetadataDocument(endpoints),
  jwks: { keys: [key.publicJwk] },
  registrationMetadata: (tokenEndpointAuthMethod: string) =>
    dynamicRegistrationMetadata(endpoints, tokenEndpointAuthMethod),
  clientAssertion: (audience: string) =>
    signClientAssertion({ key, clientId: endpoints.clientMetadataUrl, audience }),
});

export class McpOAuthClient extends Effect.Service<McpOAuthClient>()(
  "@reintersect/effect/McpOAuthClient",
  {
    effect: Effect.map(configuredClientKey, (key) =>
      makeMcpOAuthClientIdentity(clientEndpointsFor(backendUrl), key),
    ),
  },
) {}
