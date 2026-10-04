import { Duration, Schedule } from "effect";

export const DISCORD_FILE_CONCURRENCY = 4;

export const DISCORD_ARCHIVE_FILE_BATCH = 25;

export const DISCORD_FILES_IDLE_POLL = Duration.seconds(20);

export const DISCORD_FILE_RATE_LIMIT_WAIT = Duration.seconds(60);

export const DISCORD_FILE_DOWNLOAD_TIMEOUT = Duration.minutes(5);

export const DISCORD_FILE_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const DISCORD_CDN_HOSTS: ReadonlyArray<string> = [
  "cdn.discordapp.com",
  "media.discordapp.net",
];
