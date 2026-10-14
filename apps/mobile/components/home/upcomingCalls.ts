import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Duration, Order } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

export type UpcomingCall = QueryResultType<typeof queries.calls.upcomingForMember>[number];

export type UpcomingMirror = QueryResultType<typeof queries.calls.upcomingMirrorsForMember>[number];

export type UpcomingEntry =
  | { readonly kind: "call"; readonly call: UpcomingCall }
  | { readonly kind: "mirror"; readonly call: UpcomingMirror };

type UpcomingSource = UpcomingEntry["call"];

export type CallRsvp = NonNullable<UpcomingCall["participants"][number]["rsvp"]>;

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));
const HOUR_MS = Duration.toMillis(Duration.hours(1));
const DAY_MS = Duration.toMillis(Duration.days(1));
const UPCOMING_HORIZON_MS = Duration.toMillis(Duration.days(7));
const JOIN_WINDOW_MS = Duration.toMillis(Duration.minutes(15));
const WEEKDAY_HORIZON_DAYS = 6;
const DEFAULT_DURATION_MINUTES = 30;

export const upcomingWindow = (nowMs: number) => {
  const start = Math.floor(nowMs / HOUR_MS) * HOUR_MS - HOUR_MS;

  return { nowMs: start, untilMs: start + UPCOMING_HORIZON_MS + 2 * HOUR_MS };
};

const BY_STARTED = Order.mapInput(Order.number, ({ call }: UpcomingEntry) => call.startedAt ?? 0);

const BY_SCHEDULED = Order.mapInput(
  Order.number,
  ({ call }: UpcomingEntry) => call.scheduledFor ?? 0,
);

export interface OrderUpcomingOptions {
  readonly calls: ReadonlyArray<UpcomingCall>;
  readonly mirrors: ReadonlyArray<UpcomingMirror>;
  readonly nowMs: number;
}

export const orderUpcoming = ({ calls, mirrors, nowMs }: OrderUpcomingOptions) => {
  const entries = [
    ...Array.map(
      Array.filter(calls, ({ postId }) => postId !== null),
      (call): UpcomingEntry => ({ kind: "call", call }),
    ),
    ...Array.map(mirrors, (call): UpcomingEntry => ({ kind: "mirror", call })),
  ];

  return [
    ...Array.sort(
      Array.filter(entries, ({ call }) => call.status === "live"),
      BY_STARTED,
    ),
    ...Array.sort(
      Array.filter(
        entries,
        ({ call: { status, scheduledFor } }) =>
          status === "scheduled" &&
          scheduledFor !== null &&
          scheduledFor <= nowMs + UPCOMING_HORIZON_MS,
      ),
      BY_SCHEDULED,
    ),
  ];
};

export const isJoinable = (call: UpcomingSource, nowMs: number) =>
  call.status === "live" ||
  call.scheduledFor === null ||
  nowMs >= call.scheduledFor - JOIN_WINDOW_MS;

const localDayIndex = (ms: number) => {
  const date = new Date(ms);

  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

const formatScheduledFor = (scheduledFor: number, nowMs: number) => {
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }).format(scheduledFor);
  const daysAway = localDayIndex(scheduledFor) - localDayIndex(nowMs);

  if (daysAway === 0) return m.calls_format_scheduled_today({ time });
  if (daysAway === 1) return m.calls_format_scheduled_tomorrow({ time });

  const day = new Intl.DateTimeFormat(
    undefined,
    daysAway > 1 && daysAway <= WEEKDAY_HORIZON_DAYS
      ? { weekday: "short" }
      : { month: "short", day: "numeric" },
  ).format(scheduledFor);

  return m.calls_format_scheduled_day({ day, time });
};

const formatDuration = (minutes: number) => {
  if (minutes < 60) return m.calls_format_duration_minutes({ minutes });

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0
    ? m.calls_format_duration_hours({ hours })
    : m.calls_format_duration_hours_minutes({ hours, minutes: rest });
};

const formatStartsIn = (scheduledFor: number, nowMs: number) => {
  const minutes = Math.ceil((scheduledFor - nowMs) / MINUTE_MS);

  return minutes <= 0
    ? m.calls_format_starts_now()
    : m.calls_format_starts_in({ duration: formatDuration(minutes) });
};

const whenLabel = (call: UpcomingSource, nowMs: number) => {
  if (call.status === "live") return m.calls_recap_upcoming_live_now({ count: call.presentCount });
  if (call.scheduledFor === null) return "";
  if (isJoinable(call, nowMs)) return formatStartsIn(call.scheduledFor, nowMs);

  return `${formatScheduledFor(call.scheduledFor, nowMs)} · ${formatDuration(call.durationMinutes ?? DEFAULT_DURATION_MINUTES)}`;
};

export const describeCall = (call: UpcomingSource, nowMs: number) => {
  const conversationTitle =
    plainTextFromContent(call.post?.title as JSONContent | undefined) ||
    m.common_labels_untitled_conversation();
  const ownTitle = call.title?.trim() ?? "";
  const circle = call.team ? `${call.team.emoji} ${call.team.name}`.trim() : "";

  return {
    title: ownTitle === "" ? conversationTitle : ownTitle,
    subtitle: [whenLabel(call, nowMs), circle, ownTitle === "" ? "" : conversationTitle]
      .filter((part) => part !== "")
      .join(" · "),
  };
};
