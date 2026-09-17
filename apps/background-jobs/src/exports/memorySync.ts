export const MEMORY_POST_EXTRACTION_DELAY_MS = 300_000;

const DEDUPLICATION_HEADROOM_MS = 5000;

export const MEMORY_POST_EXTRACTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  delay: MEMORY_POST_EXTRACTION_DELAY_MS,
} as const;

export const memoryPostDeduplication = (
  postId: string,
  delayMs: number = MEMORY_POST_EXTRACTION_DELAY_MS,
) => ({
  id: `memory-post:${postId}`,
  ttl: Math.max(delayMs - DEDUPLICATION_HEADROOM_MS, 1),
  extend: true,
  replace: true,
});

export const memoryEditDeduplication = (conversationId: string, userMessageId: string) => ({
  id: `memory-edit:${conversationId}:${userMessageId}`,
});
