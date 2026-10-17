import { Duration, Schedule } from "effect";

export const CODE_STORAGE_ORG = "reintersect";

export const CODE_STORAGE_API_ORIGIN = `https://api.${CODE_STORAGE_ORG}.code.storage`;

export const CODE_STORAGE_GIT_ORIGIN = `https://${CODE_STORAGE_ORG}.code.storage`;

export const CODE_STORAGE_API_KEY_CONFIG = "CODE_STORAGE_API_KEY_BASE64";

export const CODE_STORAGE_GIT_USERNAME = "t";

export const CODE_STORAGE_TOKEN_LIFETIME = Duration.minutes(5);

export const CODE_STORAGE_GIT_CREDENTIAL_LIFETIME = Duration.minutes(10);

export const CODE_STORAGE_REQUEST_TIMEOUT = Duration.seconds(30);

export const CODE_STORAGE_READ_RETRIES = 3;

export const CODE_STORAGE_READ_BACKOFF = Duration.millis(200);

export const CODE_STORAGE_READ_RETRY = Schedule.exponential(CODE_STORAGE_READ_BACKOFF).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(CODE_STORAGE_READ_RETRIES)),
);
