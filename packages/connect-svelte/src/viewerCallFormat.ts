import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { stableViewerDate } from "./viewerTime";

const DAY_MS = 86_400_000;

const MINUTES_PER_HOUR = 60;

const SECONDS_PER_MINUTE = 60;

const WEEKDAY_HORIZON_DAYS = 6;

const DEFAULT_CALL_MINUTES = 30;

const LOCAL_DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const LOCAL_TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const LOCAL_WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });

const LOCAL_MONTH_DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const LOCAL_MOMENT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const localDayIndex = (ms: number) =>
  Math.round(Date.parse(`${LOCAL_DAY_KEY.format(ms)}T00:00:00Z`) / DAY_MS);

export const callDurationLabel = (minutes: number) => {
  if (minutes < MINUTES_PER_HOUR) return m.calls_format_duration_minutes({ minutes });

  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;

  return rest === 0
    ? m.calls_format_duration_hours({ hours })
    : m.calls_format_duration_hours_minutes({ hours, minutes: rest });
};

export const callLengthLabel = (durationSeconds: number) =>
  durationSeconds < SECONDS_PER_MINUTE
    ? m.calls_format_length_under_a_minute()
    : callDurationLabel(Math.round(durationSeconds / SECONDS_PER_MINUTE));

interface LocalSlotOptions {
  readonly at: number;
  readonly nowMs: number;
}

const localSlot = ({ at, nowMs }: LocalSlotOptions) => {
  const time = LOCAL_TIME.format(at);

  return Match.value(localDayIndex(at) - localDayIndex(nowMs)).pipe(
    Match.when(0, () => m.calls_format_scheduled_today({ time })),
    Match.when(1, () => m.calls_format_scheduled_tomorrow({ time })),
    Match.when(
      (days) => days > 1 && days <= WEEKDAY_HORIZON_DAYS,
      () => m.calls_format_scheduled_day({ day: LOCAL_WEEKDAY.format(at), time }),
    ),
    Match.orElse(() => m.calls_format_scheduled_day({ day: LOCAL_MONTH_DAY.format(at), time })),
  );
};

export interface CallScheduleOptions {
  readonly scheduledFor: string;
  readonly durationMinutes: number | null;
  readonly nowMs: number | null;
}

export const callScheduleLabel = ({
  scheduledFor,
  durationMinutes,
  nowMs,
}: CallScheduleOptions) => {
  const day =
    nowMs === null
      ? stableViewerDate(scheduledFor)
      : localSlot({ at: Date.parse(scheduledFor), nowMs });

  return `${day} · ${callDurationLabel(durationMinutes ?? DEFAULT_CALL_MINUTES)}`;
};

export const callMovedLabel = (scheduledFor: string, local: boolean) =>
  local ? LOCAL_MOMENT.format(Date.parse(scheduledFor)) : stableViewerDate(scheduledFor);
