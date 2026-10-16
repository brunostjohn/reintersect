import { Duration } from "effect";

export const INTEGRATION_BLOCK_STATE_MAX_BYTES = 64 * 1024;
export const INTEGRATION_BLOCK_PROPS_MAX_BYTES = 16 * 1024;
export const INTEGRATION_BLOCK_INPUT_MAX_BYTES = 16 * 1024;

export const INTEGRATION_BLOCK_SLOT_PREFIX = "slot_";

export const INTEGRATION_BLOCK_NOTIFY_SCOPE = "notifications:write";
export const INTEGRATION_BLOCK_NOTIFY_WINDOW = Duration.minutes(1);
export const INTEGRATION_BLOCK_NOTIFY_PER_WINDOW = 60;

export const INTEGRATION_BLOCK_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const INTEGRATION_BLOCK_IMAGE_MAX_DIMENSION = 8192;
export const INTEGRATION_BLOCK_IMAGE_TIMEOUT = Duration.seconds(4);
export const INTEGRATION_BLOCK_IMAGE_CONCURRENCY = 4;
export const INTEGRATION_BLOCK_IMAGE_BUCKET = "aphrodite";
export const INTEGRATION_BLOCK_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;
