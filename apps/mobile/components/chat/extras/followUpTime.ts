import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { ChatFollowUp } from "@/components/chat/model/followUps";
import type { WhenPreset } from "@/components/time/types";
import { m } from "@reintersect/copy/messages";
import { snoozeUntil } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { clockTime } from "@/lib/calendarTime";
import { calendarDayLabel, relativeDay } from "./relativeDays";

export interface FollowUpPreset {
  readonly preset: ActivitySnoozePreset;
  readonly label: () => string;
  readonly dueAt: number;
}

interface SnoozePresetLabel {
  readonly preset: ActivitySnoozePreset;
  readonly label: () => string;
}

const SNOOZE_PRESETS: ReadonlyArray<SnoozePresetLabel> = [
  { preset: "laterToday", label: m.activity_snooze_later_today },
  { preset: "tomorrow", label: m.activity_snooze_tomorrow },
  { preset: "nextWeek", label: m.activity_snooze_next_week },
  { preset: "untilReply", label: m.activity_snooze_until_reply },
];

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

export const followUpWhenPresets = ({
  now,
  timeZone,
}: FollowUpPresetOptions): ReadonlyArray<WhenPreset<ActivitySnoozePreset>> =>
  Array.map(followUpPresets({ now, timeZone }), ({ preset, label }) => ({
    key: preset,
    label: label(),
    until: (at) => Option.getOrNull(snoozeUntil({ preset, now: at, timeZone })),
  }));

interface FollowUpWhenOptions {
  readonly at: number;
  readonly now: number;
}

export const followUpWhen = ({ at, now }: FollowUpWhenOptions) => {
  const time = clockTime(at);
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
