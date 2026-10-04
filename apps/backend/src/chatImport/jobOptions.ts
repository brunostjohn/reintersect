export const CHAT_IMPORT_JOB_ATTEMPTS = 3;

export const CHAT_IMPORT_JOB_BACKOFF = { type: "exponential", delay: 5000, jitter: 0.2 } as const;
