const POST_BINDING_DELAY_MS = 2000;

const POST_BINDING_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
  delay: POST_BINDING_DELAY_MS,
} as const;

const debounced = (id: string) => ({
  id,
  ttl: POST_BINDING_DELAY_MS,
  extend: true,
  replace: true,
});

export const bindPostResourcesJob = (postId: string) => ({
  payload: { postId },
  ...POST_BINDING_JOB_OPTIONS,
  deduplication: debounced(`bind-post-resources:${postId}`),
});

export const bindPostLinksJob = (postId: string) => ({
  payload: { postId, derived: false },
  ...POST_BINDING_JOB_OPTIONS,
  deduplication: debounced(`bind-post-links:reply:${postId}`),
});
