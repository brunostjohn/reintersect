import type { DisplayedStatus, MemberStatusDuration } from "@reintersect/effect/schema";
import type { CustomStatusPreset, PresenceChoice, StatusView } from "./types";
import { m } from "@reintersect/copy/messages";
import { IN_MEETING_STATUS_EMOJI } from "@reintersect/effect/schema";
import { Duration, Match } from "effect";

export const PRESENCE_CHOICE_LABELS = {
  online: m.common_status_online(),
  idle: m.member_status_presence_idle(),
  dnd: m.member_status_presence_dnd(),
  invisible: m.member_status_presence_invisible(),
} satisfies Record<PresenceChoice, string>;

export const STATUS_DURATION_LABELS = {
  "30m": m.member_status_duration_30m(),
  "1h": m.member_status_duration_1h(),
  "4h": m.member_status_duration_4h(),
  today: m.member_status_duration_today(),
  week: m.member_status_duration_week(),
  forever: m.member_status_duration_forever(),
} satisfies Record<MemberStatusDuration, string>;

export const CUSTOM_STATUS_PRESETS: ReadonlyArray<CustomStatusPreset> = [
  { emoji: IN_MEETING_STATUS_EMOJI, text: m.member_status_preset_meeting(), duration: "1h" },
  { emoji: "🚌", text: m.member_status_preset_commuting(), duration: "30m" },
  { emoji: "🤒", text: m.member_status_preset_sick(), duration: "today" },
  { emoji: "🌴", text: m.member_status_preset_holiday(), duration: "forever" },
];

export const DEFAULT_STATUS_EMOJI = "💬";

export const STATUS_TOOLTIP_DELAY_MS = 750;

const DAY_MILLIS = Duration.toMillis(Duration.days(1));
const WEEKDAY_SPAN_DAYS = 6;

const TIME_FORMAT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const WEEKDAY_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

const formatterFor = (until: number, now: number) => {
  const days = Math.round((startOfDay(until) - startOfDay(now)) / DAY_MILLIS);

  if (days === 0) return TIME_FORMAT;
  if (days > 0 && days <= WEEKDAY_SPAN_DAYS) return WEEKDAY_TIME_FORMAT;

  return DATE_TIME_FORMAT;
};

export const formatStatusTime = (until: number, now = Date.now()) =>
  formatterFor(until, now).format(until);

export const describeStatusUntil = (until: number | null) =>
  until === null ? null : m.member_status_until({ time: formatStatusTime(until) });

export const toStatusView = (status: DisplayedStatus): StatusView =>
  Match.value(status).pipe(
    Match.discriminatorsExhaustive("kind")({
      inMeeting: ({ emoji }) => ({ emoji, text: m.member_status_in_meeting(), until: null }),
      custom: ({ emoji, text, until }) => ({ emoji, text, until }),
    }),
  );

export const describeCustomStatus = ({ text, until }: Omit<StatusView, "emoji">) => {
  if (text && until !== null) {
    return m.member_status_text_until({ text, time: formatStatusTime(until) });
  }

  return text || describeStatusUntil(until);
};
