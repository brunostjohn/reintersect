import { m } from "@reintersect/copy/messages";
import { clockTime } from "@/lib/calendarTime";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WEEKDAY_WINDOW_DAYS = 6;

export const startOfDay = (timestamp: number) => new Date(timestamp).setHours(0, 0, 0, 0);

const daysBefore = (timestamp: number, now: number) =>
  Math.round((startOfDay(now) - startOfDay(timestamp)) / DAY_MS);

export const inboxDayLabel = (timestamp: number, now: number) => {
  const days = daysBefore(timestamp, now);
  const date = new Date(timestamp);

  if (days <= 0) return m.sidebar_chrome_day_group_today();
  if (days === 1) return m.sidebar_chrome_day_group_yesterday();
  if (days <= WEEKDAY_WINDOW_DAYS) return date.toLocaleDateString(undefined, { weekday: "long" });

  const sameYear = date.getFullYear() === new Date(now).getFullYear();

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
  });
};

export const inboxRowTime = (timestamp: number, now: number) => {
  const elapsed = Math.max(0, now - timestamp);
  const minutes = Math.floor(elapsed / MINUTE_MS);
  const hours = Math.floor(elapsed / HOUR_MS);

  if (minutes < 1) return { label: m.common_time_now(), spoken: m.common_time_just_now() };

  if (hours < 1) {
    return {
      label: m.common_time_minutes_compact({ minutes }),
      spoken: m.mobile_time_minutes_ago({ minutes }),
    };
  }

  if (daysBefore(timestamp, now) === 0) {
    return {
      label: m.mobile_time_hours_compact({ hours }),
      spoken: m.mobile_time_hours_ago({ hours }),
    };
  }

  const clock = clockTime(timestamp);

  return { label: clock, spoken: clock };
};
