import { Duration } from "effect";

export const REINTERSECT_JWKS_PATH = "/.well-known/reintersect/jwks.json";
export const REINTERSECT_CALL_TOKEN_TYPE = "rei-call+jwt";
export const REINTERSECT_TOKEN_CLIENT_ID = "reintersect";
export const CALL_TOKEN_MAX_LIFETIME = Duration.minutes(5);
export const TOKEN_CLOCK_SKEW = Duration.seconds(30);
export const JWKS_TTL = Duration.minutes(10);
export const JWKS_REFRESH_MIN_AGE = Duration.seconds(30);
export const JWKS_FAILURE_TTL = Duration.seconds(5);
export const JWKS_TIMEOUT = Duration.seconds(10);
export const ES256_SIGNATURE_BYTES = 64;
