import { Duration } from "effect";

export const APP_CLIENT_ID_PREFIX = "rac_";
export const APP_CLIENT_SECRET_PREFIX = "racs_";

export const APP_RESERVED_DOMAIN_SUFFIXES = ["reintersect.com", "reintersect.app"] as const;

export const APP_SIGNING_KEY_ROTATION_GRACE = Duration.hours(24);

export const APP_DOMAIN_CHALLENGE_LABEL = "_reintersect-challenge";
export const APP_DOMAIN_CHALLENGE_PREFIX = "reintersect-app-verification=";
export const APP_DOMAIN_LOOKUP_TIMEOUT = Duration.seconds(5);
export const APP_DOMAIN_VERIFICATION_ATTEMPTS = 12;
export const APP_DOMAIN_VERIFICATION_BACKOFF = {
  type: "exponential",
  delay: 60_000,
  jitter: 0.2,
} as const;
