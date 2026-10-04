import { Duration, type Record, Schedule } from "effect";

export const DISCORD_IMAGE_RETRY_SCHEDULE = Schedule.exponential(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const DISCORD_IMAGE_MISSING_STATUSES: ReadonlyArray<number> = [403, 404];

export const ARCHIVE_IMAGE_TYPES: Record.ReadonlyRecord<string, string> = {
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  avif: "image/avif",
};
