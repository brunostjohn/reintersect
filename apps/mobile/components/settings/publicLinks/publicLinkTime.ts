import type { PublicLinkListItem } from "./types";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";

export const PUBLIC_LINK_TIME_TICK_MS = Duration.toMillis(Duration.minutes(1));

const HOUR_MS = Duration.toMillis(Duration.hours(1));

const calendarLabel = (time: Date, now: Date) =>
  time.toLocaleDateString(
    undefined,
    time.getFullYear() === now.getFullYear()
      ? { day: "numeric", month: "short" }
      : { day: "numeric", month: "short", year: "numeric" },
  );

const relativeTime = (timeMs: number, nowMs: number) => {
  const minutes = Math.floor((nowMs - timeMs) / PUBLIC_LINK_TIME_TICK_MS);
  const hours = Math.floor((nowMs - timeMs) / HOUR_MS);

  if (minutes < 1) return m.common_time_just_now();
  if (minutes === 1) return m.ui_timestamp_a_moment_ago();
  if (minutes < 60) return m.ui_timestamp_minutes_ago({ count: minutes });
  if (hours === 1) return m.ui_timestamp_an_hour_ago();
  if (hours < 24) return m.ui_timestamp_hours_ago({ count: hours });

  return calendarLabel(new Date(timeMs), new Date(nowMs));
};

export const publicLinkTimeLabel = (
  { sharedAt, snapshotAt }: Pick<PublicLinkListItem, "sharedAt" | "snapshotAt">,
  nowMs: number,
) => {
  const time = relativeTime(snapshotAt, nowMs);

  return snapshotAt > sharedAt
    ? m.public_links_row_updated({ time })
    : m.public_links_row_shared({ time });
};
