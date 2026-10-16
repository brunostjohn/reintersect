import { Duration } from "effect";

export const HEXCLAVE_API_ORIGIN = "https://api.hexclave.com";

export const HEXCLAVE_API_VERSION_PATH = "/api/v1";

export const HEXCLAVE_BETTER_AUTH_PROVIDER_ID = "better-auth-integration";

export const HEXCLAVE_KNOWN_ERROR_HEADER = "x-hexclave-known-error";

export const HEXCLAVE_SECRET_SERVER_KEY_HEADER = "x-hexclave-secret-server-key";

export const HEXCLAVE_EXCHANGE_TIMEOUT = Duration.seconds(10);

export const HEXCLAVE_QUERY_TIMEOUT = Duration.seconds(10);

export const HEXCLAVE_QUERY_TIMEOUT_GRACE = Duration.seconds(5);

export const HEXCLAVE_QUERY_RETRIES = 2;

export const HEXCLAVE_QUERY_BACKOFF = Duration.millis(500);
