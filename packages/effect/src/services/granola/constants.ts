import { Duration } from "effect";

export const GRANOLA_API_ORIGIN = "https://public-api.granola.ai";

export const GRANOLA_API_VERSION_PATH = "/v1";

export const GRANOLA_NOTE_PAGE_SIZE = 30;

export const GRANOLA_TRANSCRIPT_PAGE_SIZE = 100;

export const GRANOLA_FOLDER_PAGE_SIZE = 30;

export const GRANOLA_TRANSCRIPT_PAGE_LIMIT = 20;

export const GRANOLA_FOLDER_PAGE_LIMIT = 20;

export const GRANOLA_NOTE_LOOKUP_PAGE_LIMIT = 20;

export const GRANOLA_NOTE_LOOKUP_CONCURRENCY = 4;

export const GRANOLA_RATE_LIMIT_RETRIES = 2;

export const GRANOLA_RATE_LIMIT_BACKOFF = Duration.seconds(1);

export const GRANOLA_NOTE_WEB_URL_PREFIX = "https://notes.granola.ai/d/";

export const GRANOLA_SHARE_REDIRECT_TIMEOUT = Duration.seconds(10);
