const MAX_JOB_AGE_SECONDS = 7 * 24 * 60 * 60;

export const JOB_RETENTION = {
  removeOnComplete: { age: MAX_JOB_AGE_SECONDS, count: 500 },
  removeOnFail: { age: MAX_JOB_AGE_SECONDS, count: 50 },
} as const;
