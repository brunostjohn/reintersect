import { m } from "@reintersect/copy/messages";
import { calendarDate, clockTime } from "@/lib/calendarTime";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const STORED_AGE_TICK_MS = 30_000;

export const storedSince = (storedAt: number, now: number) => {
  const elapsed = Math.max(0, now - storedAt);

  if (elapsed < MINUTE_MS) return m.agents_review_stored_just_now();
  if (elapsed < HOUR_MS)
    return m.mobile_time_minutes_ago({ minutes: Math.floor(elapsed / MINUTE_MS) });
  if (elapsed < DAY_MS) return m.mobile_time_hours_ago({ hours: Math.floor(elapsed / HOUR_MS) });

  return m.mobile_time_calendar_date_at({
    date: calendarDate(storedAt),
    time: clockTime(storedAt),
  });
};
