import { Duration } from "effect";

export const WATCH_SEARCH_MIN_SCORE = 0.5;

export const WATCH_MATCH_MIN = 0.6;

export const WATCH_SWEEP_LAG = Duration.minutes(2);

export const WATCHED_CIRCLE_LIMIT = 200;

export const WATCH_ASKS_PER_SWEEP = 3;

export const WATCH_DAILY_FIRE_CAP = 3;

export const WATCH_DAILY_FIRE_WINDOW = Duration.days(1);

export const WATCH_RETRY_WINDOW = Duration.hours(1);

export const WATCH_COMMENT_SEARCH_LIMIT = 20;

export const WATCH_POST_SEARCH_LIMIT = 10;

export const WATCH_HYBRID_SEMANTIC_RATIO = 0.85;

export const WATCH_ORG_PAGE_SIZE = 500;

export const WATCH_ORG_CONCURRENCY = 2;

export const WATCH_FIRE_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;
