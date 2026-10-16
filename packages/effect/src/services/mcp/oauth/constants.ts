import { Duration } from "effect";

export const MCP_OAUTH_CLIENT_NAME = "Reintersect";

export const MCP_OAUTH_CLIENT_METADATA_PATH = "/oauth/mcp-client-metadata.json";

export const MCP_OAUTH_JWKS_PATH = "/oauth/mcp-jwks.json";

export const MCP_OAUTH_CALLBACK_PATH = "/integrations/mcp/callback";

export const MCP_OAUTH_CONNECT_PATH = "/integrations/mcp/connect";

export const MCP_OAUTH_METADATA_MAX_AGE_SECONDS = 300;

export const MCP_OAUTH_PENDING_TTL = Duration.minutes(10);

export const MCP_OAUTH_REFRESH_HORIZON = Duration.seconds(60);

export const MCP_OAUTH_LOCK_WAIT = Duration.seconds(20);

export const MCP_OAUTH_FETCH_TIMEOUT = Duration.seconds(10);

export const MCP_OAUTH_RESPONSE_MAX_BYTES = 1024 * 1024;

export const MCP_OAUTH_ASSERTION_LIFETIME = Duration.seconds(60);

export const MCP_OAUTH_REGISTRATION_RENEWAL = Duration.hours(1);

export const MCP_OAUTH_STATE_BYTES = 32;

export const MCP_OAUTH_STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const MCP_OAUTH_PKCE_METHOD = "S256";

export const MCP_OAUTH_CODE_RESPONSE_TYPE = "code";

export const MCP_OAUTH_OFFLINE_ACCESS_SCOPE = "offline_access";

export const MCP_OAUTH_CLIENT_ASSERTION_TYPE =
  "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

export const MCP_OAUTH_BEARER_TOKEN_TYPE = "bearer";
