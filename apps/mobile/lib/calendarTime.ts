import { getCalendars } from "expo-localization";

const uses24HourClock = getCalendars()[0]?.uses24hourClock;

export const CLOCK_HOUR_OPTIONS: Intl.DateTimeFormatOptions =
  uses24HourClock == null ? {} : { hour12: !uses24HourClock };

const CLOCK_TIME = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

export const clockTime = (value: Date | number): string => CLOCK_TIME.format(new Date(value));

const CALENDAR_DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export const calendarDate = (value: Date | number): string => CALENDAR_DATE.format(new Date(value));

export const isSameCalendarDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
