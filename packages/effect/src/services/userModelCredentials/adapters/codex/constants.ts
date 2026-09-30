import { Duration } from "effect";

export const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
export const ISSUER = "https://auth.openai.com";
export const REDIRECT_URI = "http://localhost:1455/auth/callback";
export const CODEX_API_ENDPOINT = "https://chatgpt.com/backend-api/codex/responses";
export const CODEX_MODELS_ENDPOINT = "https://chatgpt.com/backend-api/codex/models";
export const CODEX_CLIENT_VERSION = "0.159.0";
export const REFRESH_MARGIN_MS = 15 * 60 * 1000;

export const ORIGINATOR = "codex_cli_rs";
export const CODEX_USER_AGENT = `${ORIGINATOR}/${CODEX_CLIENT_VERSION}`;

export const DEVICE_API_BASE = `${ISSUER}/api/accounts`;
export const DEVICE_VERIFICATION_URL = `${ISSUER}/codex/device`;
export const DEVICE_REDIRECT_URI = `${ISSUER}/deviceauth/callback`;
export const DEVICE_CODE_TTL = Duration.minutes(15);
export const DEVICE_POLL_FALLBACK_INTERVAL_SECONDS = 5;

export const AUTH_CLAIM = "https://api.openai.com/auth";
