import type { MemberStatusDuration } from "@reintersect/effect/schema";
import type { WhenPreset } from "@/components/time/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import type { PresenceChoice } from "@/lib/presence/types";
import type { ClearAfter, CustomStatusPreset } from "./types";
import { m } from "@reintersect/copy/messages";
import { IN_MEETING_STATUS_EMOJI, MEMBER_STATUS_DURATIONS } from "@reintersect/effect/schema";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { Array, Match, Option, Schema } from "effect";
import { describeStatusUntil } from "@/lib/presence/memberStatus";
import { KEEP_UNTIL, presetUntil, TYPED_UNTIL } from "./statusTiming";

export const PRESENCE_CHOICE_ICONS = {
  online: "circle-dot",
  idle: "moon",
  dnd: "circle-minus",
  invisible: "circle-off",
} satisfies Record<PresenceChoice, NativeIconName>;

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export const durationLabel = (duration: MemberStatusDuration) =>
  Match.value(duration).pipe(
    Match.when("30m", () => m.member_status_duration_30m()),
    Match.when("1h", () => m.member_status_duration_1h()),
    Match.when("4h", () => m.member_status_duration_4h()),
    Match.when("today", () => m.member_status_duration_today()),
    Match.when("week", () => m.member_status_duration_week()),
    Match.when("forever", () => m.member_status_duration_forever()),
    Match.exhaustive,
  );

export interface ClearAfterLabelOptions {
  readonly option: ClearAfter;
  readonly keptUntil: number | null;
  readonly typedUntil: number | null;
}

const untilLabel = (until: number | null) =>
  describeStatusUntil(until) ?? m.member_status_duration_forever();

export const clearAfterLabel = ({ option, keptUntil, typedUntil }: ClearAfterLabelOptions) =>
  Match.value(option).pipe(
    Match.when(KEEP_UNTIL, () => untilLabel(keptUntil)),
    Match.when(TYPED_UNTIL, () => untilLabel(typedUntil)),
    Match.orElse(durationLabel),
  );

export const customStatusPresets = (): ReadonlyArray<CustomStatusPreset> => [
  { emoji: IN_MEETING_STATUS_EMOJI, text: m.member_status_preset_meeting(), duration: "1h" },
  { emoji: "🚌", text: m.member_status_preset_commuting(), duration: "30m" },
  { emoji: "🤒", text: m.member_status_preset_sick(), duration: "today" },
  { emoji: "🌴", text: m.member_status_preset_holiday(), duration: "forever" },
];

export const statusWhenPresets = (
  timeZone: string,
): ReadonlyArray<WhenPreset<MemberStatusDuration>> =>
  Array.map(MEMBER_STATUS_DURATIONS, (duration) => ({
    key: duration,
    label: durationLabel(duration),
    until: (now: number) => presetUntil({ duration, now, timeZone }),
    separated: duration === "forever",
  }));

export const unicodeStatusEmoji = (emoji: string) =>
  decodeReactionKey(emoji).pipe(
    Option.flatMap((key) => (key._tag === "unicode" ? Option.some(key.emoji) : Option.none())),
    Option.getOrNull,
  );
