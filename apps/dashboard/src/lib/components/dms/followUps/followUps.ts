import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { FollowUpKind } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { snoozeUntil } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { SNOOZE_PRESETS } from "$lib/components/activity/activityReasons";
import { calendarDayLabel, relativeDay } from "$lib/components/dms/promises/promises";

export type FollowUpMessageKey = "dmMessageId" | "chatMessageId";

export interface FollowUpSource {
  readonly id: string;
  readonly kind: FollowUpKind;
  readonly dueAt: number;
  readonly status: string;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly teamId: string | null;
}

export interface ChatFollowUp {
  readonly id: string;
  readonly messageId: string;
  readonly kind: FollowUpKind;
  readonly dueAt: number;
}

export interface FollowUpPreset {
  readonly preset: ActivitySnoozePreset;
  readonly label: () => string;
  readonly dueAt: number;
}

export type ChatFollowUpLookup = ReadonlyMap<string, ChatFollowUp>;

const FOLLOW_UP_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

interface FollowUpLookupOptions {
  readonly rows: ReadonlyArray<FollowUpSource>;
  readonly key: FollowUpMessageKey;
  readonly teamId?: string;
}

export const followUpsByMessage = ({
  rows,
  key,
  teamId,
}: FollowUpLookupOptions): ChatFollowUpLookup =>
  new Map(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.fromNullable(row[key]),
        Option.filter(
          () => row.status === "pending" && (teamId === undefined || row.teamId === teamId),
        ),
        Option.map(
          (messageId) =>
            [messageId, { id: row.id, messageId, kind: row.kind, dueAt: row.dueAt }] as const,
        ),
      ),
    ),
  );

interface FollowUpPresetOptions {
  readonly now: number;
  readonly timeZone: string | null;
}

export const followUpPresets = ({
  now,
  timeZone,
}: FollowUpPresetOptions): ReadonlyArray<FollowUpPreset> =>
  Array.filterMap(SNOOZE_PRESETS, ({ preset, label }) =>
    Option.map(snoozeUntil({ preset, now, timeZone }), (dueAt) => ({ preset, label, dueAt })),
  );

export interface CircleMembershipSource {
  readonly disabled: boolean;
  readonly joinedAt: number | null;
}

export const isJoinedCircleMember = (membership: CircleMembershipSource | null | undefined) =>
  membership != null && !membership.disabled && membership.joinedAt !== null;

interface FollowUpKindOptions {
  readonly ownMessage: boolean;
  readonly noteToSelf: boolean;
}

export const followUpKindFor = ({ ownMessage, noteToSelf }: FollowUpKindOptions): FollowUpKind =>
  ownMessage && !noteToSelf ? "noReplyBy" : "remindMe";

interface FollowUpWhenOptions {
  readonly at: number;
  readonly now: number;
}

export const followUpWhen = ({ at, now }: FollowUpWhenOptions) => {
  const time = FOLLOW_UP_TIME_FORMAT.format(at);
  const day = relativeDay({ at, now });
  if (day.kind === "today") return m.dm_extras_when_today({ time });
  if (day.kind === "tomorrow") return m.dm_extras_when_tomorrow({ time });

  return m.dm_extras_when_day({ day: calendarDayLabel({ at, now }), time });
};

export const followUpMarkerLabel = ({ kind, dueAt }: ChatFollowUp, now: number) => {
  const when = followUpWhen({ at: dueAt, now });

  return kind === "noReplyBy"
    ? m.dm_extras_follow_up_marker_no_reply({ when })
    : m.dm_extras_follow_up_marker_remind({ when });
};
