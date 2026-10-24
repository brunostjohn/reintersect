const SEARCH_SYNC_DEBOUNCE_MS = 1000;
const SEARCH_SYNC_DEDUPLICATION_TTL_MS = 900;

export const MEMORY_SYNC_BATCH_SIZE = 25;

export const BACKGROUND_SEARCH_SYNC_PRIORITY = 10;

export const SEARCH_SYNC_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
  delay: SEARCH_SYNC_DEBOUNCE_MS,
} as const;

export const searchSyncDeduplication = (id: string) => ({
  id,
  // Expire before the delayed job can become active so a mutation racing with
  // promotion always queues a trailing sync instead of being suppressed.
  ttl: SEARCH_SYNC_DEDUPLICATION_TTL_MS,
  extend: true,
  replace: true,
});
