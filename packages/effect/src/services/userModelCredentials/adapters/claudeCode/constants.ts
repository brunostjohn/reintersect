import { Duration } from "effect";
import { STREAM_TIMEOUT } from "#ai/adapters/claudeCode/constants";

export const AUTH_URL = "https://claude.ai/oauth/authorize";
export const TOKEN_URL = "https://api.anthropic.com/v1/oauth/token";
export const CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
export const REDIRECT_URI = "https://console.anthropic.com/oauth/code/callback";
export const SCOPE = "org:create_api_key user:profile user:inference";
export const REFRESH_MARGIN_MS = Duration.toMillis(STREAM_TIMEOUT) + 5 * 60 * 1000;
