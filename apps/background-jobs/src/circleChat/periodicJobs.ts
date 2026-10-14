export const CIRCLE_CHAT_PERIODIC_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const SWEEP_SCHEDULE_CONCURRENCY = 4;

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const utcDayStart = (ms: number) => new Date(`${utcDay(ms)}T00:00:00.000Z`);
