import { m } from "@reintersect/copy/messages";
import { useEffect, useState } from "react";
import { calendarDate, clockTime, isSameCalendarDay } from "@/lib/calendarTime";

interface TimestampInfo {
  time: string;
  nextUpdate: Date | undefined;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const startOfIsoWeek = (date: Date): Date => {
  const result = startOfDay(date);
  const daysSinceMonday = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - daysSinceMonday);
  return result;
};

const isSameIsoWeek = (a: Date, b: Date): boolean =>
  startOfIsoWeek(a).getTime() === startOfIsoWeek(b).getTime();

const startOfNextMinute = (now: Date): Date => {
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(next.getMinutes() + 1);
  return next;
};

const startOfNextHour = (now: Date): Date => {
  const next = new Date(now);
  next.setMinutes(0, 0, 0);
  next.setHours(next.getHours() + 1);
  return next;
};

const startOfNextDay = (now: Date): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

const startOfPreviousDay = (now: Date): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

const getDisplayTime = (postDate: Date, now: Date): TimestampInfo => {
  const diffMs = now.getTime() - postDate.getTime();
  const diffInMinutes = Math.trunc(diffMs / MS_PER_MINUTE);
  const diffInHours = Math.trunc(diffMs / MS_PER_HOUR);

  if (diffInMinutes < 1) {
    return { time: m.common_time_just_now(), nextUpdate: startOfNextMinute(now) };
  }

  if (diffInMinutes === 1) {
    return { time: m.ui_timestamp_a_moment_ago(), nextUpdate: startOfNextMinute(now) };
  }

  if (diffInMinutes < 60) {
    return {
      time: m.mobile_time_minutes_ago({ minutes: diffInMinutes }),
      nextUpdate: startOfNextMinute(now),
    };
  }

  if (diffInHours === 1) {
    return { time: m.ui_timestamp_an_hour_ago(), nextUpdate: startOfNextHour(now) };
  }

  if (diffInHours <= 3) {
    return {
      time: m.mobile_time_hours_ago({ hours: diffInHours }),
      nextUpdate: startOfNextHour(now),
    };
  }

  if (isSameCalendarDay(postDate, now)) {
    return { time: clockTime(postDate), nextUpdate: startOfNextDay(now) };
  }

  if (isSameCalendarDay(postDate, startOfPreviousDay(now))) {
    return {
      time: m.mobile_time_yesterday_at({ time: clockTime(postDate) }),
      nextUpdate: startOfNextDay(now),
    };
  }

  if (isSameIsoWeek(postDate, now)) {
    const weekday = postDate.toLocaleDateString(undefined, { weekday: "long" });
    return {
      time: m.mobile_time_weekday_at({ weekday, time: clockTime(postDate) }),
      nextUpdate: undefined,
    };
  }

  return {
    time: m.mobile_time_calendar_date_at({
      date: calendarDate(postDate),
      time: clockTime(postDate),
    }),
    nextUpdate: undefined,
  };
};

export const useTimestamp = (timestamp: number | Date): string => {
  const timestampMs = timestamp instanceof Date ? timestamp.getTime() : timestamp;
  const [currentTime, setCurrentTime] = useState(() => new Date());

  const { time, nextUpdate } = getDisplayTime(new Date(timestampMs), currentTime);

  const nextUpdateMs = nextUpdate?.getTime();

  useEffect(() => {
    if (nextUpdateMs === undefined) {
      return undefined;
    }

    const delay = nextUpdateMs - Date.now();

    if (delay <= 0) {
      setCurrentTime(new Date());
      return undefined;
    }

    const timeout = setTimeout(() => {
      setCurrentTime(new Date());
    }, delay);

    return () => {
      clearTimeout(timeout);
    };
  }, [nextUpdateMs]);

  return time;
};
