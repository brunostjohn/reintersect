import { Duration } from "effect";

export const CLAUDE_CODE_VERSION = "2.1.284";
export const CLAUDE_AGENT_SDK_VERSION = "0.3.284";
export const CLAUDE_CODE_ENTRYPOINT = "sdk-cli";
export const CLAUDE_CODE_USER_AGENT = `claude-cli/${CLAUDE_CODE_VERSION} (external, ${CLAUDE_CODE_ENTRYPOINT})`;
export const BILLING_HEADER_PREFIX = "x-anthropic-billing-header: ";
export const FINGERPRINT_SALT = "59cf53e54c78";
export const AGENT_SDK_SYSTEM_PROMPT =
  "You are a Claude agent, built on Anthropic's Claude Agent SDK.";
export const CCH_PLACEHOLDER = "cch=00000";
export const CCH_SEED = 0x4d659218e32a3268n;
export const CLAUDE_CODE_BETA = "claude-code-20250219";
export const OAUTH_BETA = "oauth-2025-04-20";
export const CLAUDE_CODE_PLACEHOLDER_TOKEN = "claude-code-oauth";

export const ANTHROPIC_API_ORIGIN = "https://api.anthropic.com";
export const ANTHROPIC_BASE_URL = `${ANTHROPIC_API_ORIGIN}/v1`;
export const ANTHROPIC_MESSAGES_PATH = "/v1/messages";

export const SESSION_TTL_MIN = Duration.minutes(30);
export const SESSION_TTL_MAX = Duration.minutes(300);
export const STREAM_TIMEOUT = Duration.minutes(30);
export const MESSAGES_TIMEOUT = Duration.seconds(30);
