import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { useNow } from "@/components/calls/useNow";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));
const HOUR_MS = Duration.toMillis(Duration.hours(1));
const DAY_MS = Duration.toMillis(Duration.days(1));
const WEEK_MS = Duration.toMillis(Duration.weeks(1));

const monthsBetween = (from: Date, to: Date) => {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();

  return to.getDate() < from.getDate() ? months - 1 : months;
};

const compactUnit = (timeMs: number, nowMs: number) => {
  const elapsed = nowMs - timeMs;
  const months = monthsBetween(new Date(timeMs), new Date(nowMs));
  const count = (unitMs: number) => ({ count: Math.floor(elapsed / unitMs) });

  if (elapsed < HOUR_MS) return m.ui_timestamp_compact_minutes(count(MINUTE_MS));
  if (elapsed < DAY_MS) return m.ui_timestamp_compact_hours(count(HOUR_MS));
  if (elapsed < WEEK_MS) return m.ui_timestamp_compact_days(count(DAY_MS));
  if (months < 1) return m.ui_timestamp_compact_weeks(count(WEEK_MS));

  return m.ui_timestamp_compact_months({ count: months });
};

export const compactTimeAgo = (timeMs: number, nowMs: number) => {
  if (nowMs - timeMs < MINUTE_MS) return m.common_time_just_now();
  if (monthsBetween(new Date(timeMs), new Date(nowMs)) >= 12) {
    return new Date(timeMs).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  return m.circles_event_time_ago({ time: compactUnit(timeMs, nowMs) });
};

export const useCompactTimeAgo = (timeMs: number) => {
  const nowMs = useNow(MINUTE_MS);

  return compactTimeAgo(timeMs, nowMs);
};

export const compactTime = (timeMs: number, nowMs: number) => {
  if (nowMs - timeMs < MINUTE_MS) return m.common_time_now();
  const months = monthsBetween(new Date(timeMs), new Date(nowMs));
  if (months >= 12) return m.ui_timestamp_compact_years({ count: Math.floor(months / 12) });

  return compactUnit(timeMs, nowMs);
};

export const useCompactTime = (timeMs: number) => {
  const nowMs = useNow(MINUTE_MS);

  return compactTime(timeMs, nowMs);
};
