import { DateTime, Duration, Match, Option, Schema } from "effect";
import { instantOfWallClock, wallClockOf } from "#utils/zonedWallClock";

export const MEMBER_STATUS_DURATIONS = ["30m", "1h", "4h", "today", "week", "forever"] as const;
export const MemberStatusDurationSchema = Schema.Literal(...MEMBER_STATUS_DURATIONS);
export type MemberStatusDuration = typeof MemberStatusDurationSchema.Type;

export const MEMBER_PRESENCE_OVERRIDES = ["idle", "dnd", "invisible"] as const;
export const MemberPresenceOverrideSchema = Schema.Literal(...MEMBER_PRESENCE_OVERRIDES);
export type MemberPresenceOverride = typeof MemberPresenceOverrideSchema.Type;

export type MemberPresence = "online" | "idle" | "dnd" | "offline";

export const CUSTOM_STATUS_TEXT_MAX = 100;
export const MEMBER_STATUS_UNTIL_MAX = Duration.days(366);
export const IN_MEETING_STATUS_EMOJI = "📅";
export const CALL_RINGING_NOTIFICATION_TYPE = "call-ringing";

type Instant = Date | number;

const epochMillis = (instant: Instant) => DateTime.toEpochMillis(DateTime.unsafeMake(instant));

const FIXED_DURATIONS = {
  "30m": Duration.minutes(30),
  "1h": Duration.hours(1),
  "4h": Duration.hours(4),
} as const;

export interface StatusUntilOptions {
  readonly duration: MemberStatusDuration;
  readonly now: Instant;
  readonly timeZone: string | null;
}

const zonedNow = ({ now, timeZone }: Omit<StatusUntilOptions, "duration">) =>
  DateTime.makeZoned(now, { timeZone: timeZone ?? "UTC" }).pipe(
    Option.getOrElse(() => DateTime.unsafeMakeZoned(now, { timeZone: "UTC" })),
  );

const localEndOf = (options: Omit<StatusUntilOptions, "duration">, unit: "day" | "week") => {
  const zoned = zonedNow(options);
  const wallEnd = DateTime.endOf(wallClockOf(zoned), unit, { weekStartsOn: 1 });

  return new Date(instantOfWallClock(zoned, wallEnd));
};

export const statusUntil = ({ duration, now, timeZone }: StatusUntilOptions) =>
  Match.value(duration).pipe(
    Match.when("forever", () => null),
    Match.when("today", () => localEndOf({ now, timeZone }, "day")),
    Match.when("week", () => localEndOf({ now, timeZone }, "week")),
    Match.orElse((fixed) =>
      DateTime.toDateUtc(DateTime.addDuration(DateTime.unsafeMake(now), FIXED_DURATIONS[fixed])),
    ),
  );

interface ExpiringOptions {
  readonly until: Instant | null;
  readonly now: Instant;
}

const isLive = ({ until, now }: ExpiringOptions) =>
  until === null || epochMillis(until) > epochMillis(now);

export interface ActivePresenceOverrideOptions extends ExpiringOptions {
  readonly override: MemberPresenceOverride | null;
}

export const activePresenceOverride = ({ override, until, now }: ActivePresenceOverrideOptions) =>
  Option.fromNullable(override).pipe(
    Option.filter(() => isLive({ until, now })),
    Option.getOrNull,
  );

export interface ActiveCustomStatus {
  readonly emoji: string;
  readonly text: string | null;
  readonly until: number | null;
}

export interface ActiveCustomStatusOptions extends ExpiringOptions {
  readonly emoji: string | null;
  readonly text: string | null;
}

export const activeCustomStatus = ({
  emoji,
  text,
  until,
  now,
}: ActiveCustomStatusOptions): ActiveCustomStatus | null =>
  Option.fromNullable(emoji).pipe(
    Option.filter(() => isLive({ until, now })),
    Option.map((liveEmoji) => ({
      emoji: liveEmoji,
      text,
      until: Option.getOrNull(Option.map(Option.fromNullable(until), epochMillis)),
    })),
    Option.getOrNull,
  );

export interface InMeetingStatus {
  readonly kind: "inMeeting";
  readonly emoji: string;
  readonly since: number;
}

export interface CustomDisplayedStatus extends ActiveCustomStatus {
  readonly kind: "custom";
}

export type DisplayedStatus = InMeetingStatus | CustomDisplayedStatus;

export interface DisplayedStatusOptions {
  readonly customStatus: ActiveCustomStatus | null;
  readonly inCallSince: Instant | null;
}

export const displayedStatus = ({
  customStatus,
  inCallSince,
}: DisplayedStatusOptions): DisplayedStatus | null =>
  Option.fromNullable(inCallSince).pipe(
    Option.map(
      (since): DisplayedStatus => ({
        kind: "inMeeting",
        emoji: IN_MEETING_STATUS_EMOJI,
        since: epochMillis(since),
      }),
    ),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(customStatus),
        (status): DisplayedStatus => ({ kind: "custom", ...status }),
      ),
    ),
    Option.getOrNull,
  );

export interface ResolveMemberPresenceOptions extends ActivePresenceOverrideOptions {
  readonly connected: boolean;
  readonly autoIdle: boolean;
}

export const resolveMemberPresence = ({
  connected,
  autoIdle,
  override,
  until,
  now,
}: ResolveMemberPresenceOptions): MemberPresence =>
  Match.value(activePresenceOverride({ override, until, now })).pipe(
    Match.when("invisible", () => "offline" as const),
    Match.when(
      () => !connected,
      () => "offline" as const,
    ),
    Match.when("dnd", () => "dnd" as const),
    Match.when(
      (active) => active === "idle" || autoIdle,
      () => "idle" as const,
    ),
    Match.orElse(() => "online" as const),
  );

export interface DndSilencesAlertOptions extends ActivePresenceOverrideOptions {
  readonly dndCallsRing: boolean;
  readonly callRing: boolean;
}

export const dndSilencesAlert = ({
  override,
  until,
  now,
  dndCallsRing,
  callRing,
}: DndSilencesAlertOptions) =>
  activePresenceOverride({ override, until, now }) === "dnd" && !(callRing && dndCallsRing);
