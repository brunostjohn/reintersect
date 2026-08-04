import { Duration } from "effect";

export const DEFAULT_CLI_VERSION = "2.1.88";
export const DEFAULT_ENTRYPOINT = "cli";
export const OAUTH_BETA = "oauth-2025-04-20";
export const COMPACT_BETA = "compact-2026-01-12";
export const FINGERPRINT_SALT = "59cf53e54c78";
export const SESSION_TTL_MIN = Duration.minutes(30);
export const SESSION_TTL_MAX = Duration.minutes(300);
