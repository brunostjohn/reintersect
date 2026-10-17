import type { DisplayedStatus } from "@reintersect/effect/schema";
import type { PresenceChoice, StatusView } from "./types";
import { m } from "@reintersect/copy/messages";
import { Duration, Match } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

export type StatusTimeSpan = "today" | "week" | "later";

export const DEFAULT_STATUS_EMOJI = "💬";

const DAY_MILLIS = Duration.toMillis(Duration.days(1));
const WEEKDAY_SPAN_DAYS = 6;

const STATUS_TIME_FORMATS = {
  today: new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }),
  week: new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }),
  later: new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }),
} satisfies Record<StatusTimeSpan, Intl.DateTimeFormat>;

export const presenceChoiceLabel = (presence: PresenceChoice) =>
  Match.value(presence).pipe(
    Match.when("online", () => m.common_status_online()),
    Match.when("idle", () => m.member_status_presence_idle()),
    Match.when("dnd", () => m.member_status_presence_dnd()),
    Match.when("invisible", () => m.member_status_presence_invisible()),
    Match.exhaustive,
  );

export const toStatusView = (status: DisplayedStatus): StatusView =>
  Match.value(status).pipe(
    Match.discriminatorsExhaustive("kind")({
      inMeeting: ({ emoji }) => ({ emoji, text: m.member_status_in_meeting(), until: null }),
      custom: ({ emoji, text, until }) => ({ emoji, text, until }),
    }),
  );

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

export const statusTimeSpan = (until: number, now: number): StatusTimeSpan => {
  const days = Math.round((startOfDay(until) - startOfDay(now)) / DAY_MILLIS);

  if (days === 0) return "today";
  if (days > 0 && days <= WEEKDAY_SPAN_DAYS) return "week";

  return "later";
};

export const formatStatusTime = (until: number, now = Date.now()) =>
  STATUS_TIME_FORMATS[statusTimeSpan(until, now)].format(until);

export const describeStatusUntil = (until: number | null) =>
  until === null ? null : m.member_status_until({ time: formatStatusTime(until) });
