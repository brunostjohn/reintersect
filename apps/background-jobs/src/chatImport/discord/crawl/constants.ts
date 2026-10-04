import { Duration } from "effect";

export const DISCORD_CRAWL_MESSAGES_PER_RUN = 1000;

export const DISCORD_CRAWL_THREAD_MESSAGES_PER_RUN = 2000;

export const DISCORD_CRAWL_RATE_LIMIT_WAIT = Duration.seconds(60);

export const DISCORD_HISTORY_GATE_WAIT = Duration.minutes(1);
