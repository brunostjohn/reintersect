import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Duration, Option, Order } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";
import { memberDisplayName } from "@/lib/people";

export type UpcomingCallRow = QueryResultType<typeof queries.calls.upcomingForMember>[number];

export type UpcomingCall = UpcomingCallRow & { readonly postId: string };

export type UpcomingPairCall = UpcomingCallRow & {
  readonly dmMemberAId: string;
  readonly dmMemberBId: string;
};

export type UpcomingMirror = QueryResultType<typeof queries.calls.upcomingMirrorsForMember>[number];

export type UpcomingEntry =
  | { readonly kind: "call"; readonly call: UpcomingCall }
  | { readonly kind: "pair"; readonly call: UpcomingPairCall }
  | { readonly kind: "mirror"; readonly call: UpcomingMirror };

type UpcomingSource = UpcomingEntry["call"];

export type CallRsvp = NonNullable<UpcomingCallRow["participants"][number]["rsvp"]>;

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

const circleEntry = (call: UpcomingCallRow) =>
  Option.map(
    Option.fromNullable(call.postId),
    (postId): UpcomingEntry => ({ kind: "call", call: { ...call, postId } }),
  );

const pairEntry = (call: UpcomingCallRow) =>
  Option.map(
    Option.all({
      dmMemberAId: Option.fromNullable(call.dmMemberAId),
      dmMemberBId: Option.fromNullable(call.dmMemberBId),
    }),
    (pair): UpcomingEntry => ({ kind: "pair", call: { ...call, ...pair } }),
  );

export const pairPartnerId = (
  { dmMemberAId, dmMemberBId }: Pick<UpcomingPairCall, "dmMemberAId" | "dmMemberBId">,
  viewerMemberId: string,
) => (dmMemberAId === viewerMemberId ? dmMemberBId : dmMemberAId);

export interface OrderUpcomingOptions {
  readonly calls: ReadonlyArray<UpcomingCallRow>;
  readonly mirrors: ReadonlyArray<UpcomingMirror>;
  readonly nowMs: number;
}

export const orderUpcoming = ({ calls, mirrors, nowMs }: OrderUpcomingOptions) => {
  const entries = [
    ...Array.filterMap(calls, (call) => Option.orElse(circleEntry(call), () => pairEntry(call))),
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

const pairTitle = (call: UpcomingPairCall, viewerMemberId: string) => {
  const partnerId = pairPartnerId(call, viewerMemberId);
  const partner = call.participants.find(({ memberId }) => memberId === partnerId);

  return partner?.member
    ? m.calls_dm_title({ name: memberDisplayName(partner.member.user) })
    : m.circle_chat_stream_call_untitled({ noun: "call" });
};

const postTitle = (call: UpcomingSource) =>
  plainTextFromContent(call.post?.title as JSONContent | undefined) ||
  m.common_labels_untitled_conversation();

export interface DescribeEntryOptions {
  readonly entry: UpcomingEntry;
  readonly nowMs: number;
  readonly viewerMemberId: string;
}

export const describeEntry = ({ entry, nowMs, viewerMemberId }: DescribeEntryOptions) => {
  const { call } = entry;
  const conversationTitle =
    entry.kind === "pair" ? pairTitle(entry.call, viewerMemberId) : postTitle(call);
  const ownTitle = call.title?.trim() ?? "";
  const circle = call.team ? `${call.team.emoji} ${call.team.name}`.trim() : "";

  return {
    title: ownTitle === "" ? conversationTitle : ownTitle,
    subtitle: [whenLabel(call, nowMs), circle, ownTitle === "" ? "" : conversationTitle]
      .filter((part) => part !== "")
      .join(" · "),
  };
};
