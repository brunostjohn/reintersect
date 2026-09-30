import {
  type CalendarDate,
  fromDate,
  parseTime,
  toCalendarDate,
  toCalendarDateTime,
  toZoned,
} from "@internationalized/date";
import { m } from "@reintersect/copy/messages";
import { CALL_INVITEES_MAX, CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array } from "effect";

export const CALL_DURATION_OPTIONS = [15, 30, 45, 60, 90] as const;

export const DEFAULT_CALL_DURATION_MINUTES = 30;

export const CALL_TIME_STEP_MINUTES = 15;

export type ScheduleCallInvalidReason = "past_time" | "missing_time" | "too_many_emails";

export interface ScheduleCallDraft {
  date: CalendarDate | undefined;
  time: string | undefined;
  timeZone: string;
  inviteEmailCount: number;
  nowMs: number;
}

export interface ScheduledStartOptions {
  date: CalendarDate;
  time: string;
  timeZone: string;
}

const pad = (value: number) => value.toString().padStart(2, "0");

export const CALL_TIME_SLOTS = Array.makeBy((24 * 60) / CALL_TIME_STEP_MINUTES, (index) => {
  const minutes = index * CALL_TIME_STEP_MINUTES;

  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
});

export const formatTimeSlot = (slot: string, locale?: string) => {
  const { hour, minute } = parseTime(slot);

  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(Date.UTC(2000, 0, 1, hour, minute));
};

export const scheduledStartMs = ({ date, time, timeZone }: ScheduledStartOptions) =>
  toZoned(toCalendarDateTime(date, parseTime(time)), timeZone, "compatible")
    .toDate()
    .getTime();

export const scheduledStartFields = (startMs: number, timeZone: string) => {
  const start = fromDate(new Date(startMs), timeZone);

  return { date: toCalendarDate(start), time: `${pad(start.hour)}:${pad(start.minute)}` };
};

export const nextQuarterHour = (nowMs: number, timeZone: string) => {
  const stepMs = CALL_TIME_STEP_MINUTES * 60_000;
  const next = fromDate(new Date(Math.ceil((nowMs + 1) / stepMs) * stepMs), timeZone);

  return {
    date: toCalendarDate(next),
    time: `${pad(next.hour)}:${pad(next.minute - (next.minute % CALL_TIME_STEP_MINUTES))}`,
  };
};

export const validateScheduleCall = ({
  date,
  time,
  timeZone,
  inviteEmailCount,
  nowMs,
}: ScheduleCallDraft) => {
  if (date === undefined || time === undefined) return "missing_time";
  if (scheduledStartMs({ date, time, timeZone }) <= nowMs) return "past_time";
  if (inviteEmailCount > CALL_INVITEES_MAX) return "too_many_emails";

  return undefined;
};

export const SCHEDULE_CALL_ERRORS = {
  missing_time: m.calls_schedule_error_missing_time(),
  past_time: m.calls_schedule_error_past_time(),
  too_many_emails: m.calls_schedule_error_too_many_emails({ max: CALL_INVITEES_MAX }),
} satisfies Record<ScheduleCallInvalidReason, string>;

export const normalizeCallTitle = (title: string) => {
  const trimmed = title.trim().slice(0, CALL_TITLE_MAX_LENGTH).trim();

  return trimmed === "" ? undefined : trimmed;
};
