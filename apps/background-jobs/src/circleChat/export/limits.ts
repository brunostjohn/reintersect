import { Duration, Schedule } from "effect";

export const EXPORT_PAGE_ROWS = 500;

export const EXPORT_PART_ROWS = 5000;

export const EXPORT_PAGE_PAUSE = Duration.millis(250);

export const EXPORT_STATEMENT_TIMEOUT = Duration.seconds(30);

export const EXPORT_TRANSACTION_TIMEOUT = Duration.seconds(45);

export const EXPORT_SETTLE_LAG = Duration.minutes(30);

export const EXPORT_ARCHIVE_AFTER = Duration.days(30);

export const EXPORT_ARCHIVE_ROWS = 500;

export const EXPORT_STORAGE_RETRY = Schedule.exponential(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);
