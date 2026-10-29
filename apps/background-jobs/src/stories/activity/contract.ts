import { Duration } from "effect";

export const STORY_ACTIVITY_DAYS = 90;

const DAY_MS = Duration.toMillis(Duration.days(1));

export const storyActivitySince = (nowMs: number) =>
  Math.floor(nowMs / DAY_MS) * DAY_MS - (STORY_ACTIVITY_DAYS - 1) * DAY_MS;
