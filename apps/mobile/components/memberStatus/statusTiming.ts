import type {
  ActiveCustomStatus,
  MemberPresenceOverride,
  MemberStatusDuration,
} from "@reintersect/effect/schema";
import type { WhenChoice } from "@/components/time/types";
import type { ClearAfter, StatusClock } from "./types";
import { MEMBER_STATUS_DURATIONS, statusUntil } from "@reintersect/effect/schema";
import { Match } from "effect";

export const KEEP_UNTIL = "keep" satisfies ClearAfter;
export const TYPED_UNTIL = "typed" satisfies ClearAfter;

export interface PresetUntilOptions extends StatusClock {
  readonly duration: MemberStatusDuration;
}

export const presetUntil = ({ duration, now, timeZone }: PresetUntilOptions) =>
  statusUntil({ duration, now, timeZone })?.getTime() ?? null;

export const ONLINE_PRESENCE_ARGS = { override: null, until: null } as const;

export interface PresetPresenceOptions extends PresetUntilOptions {
  readonly override: MemberPresenceOverride;
}

export const presetPresenceArgs = ({ override, ...preset }: PresetPresenceOptions) => ({
  override,
  until: presetUntil(preset),
  duration: preset.duration,
  source: "preset" as const,
});

export const typedPresenceArgs = (override: MemberPresenceOverride, until: number) => ({
  override,
  until,
  source: "typed" as const,
});

export const whenChoicePresenceArgs = (
  override: MemberPresenceOverride,
  choice: WhenChoice<MemberStatusDuration>,
) =>
  choice.source === "typed"
    ? typedPresenceArgs(override, choice.untilMs)
    : { override, until: choice.untilMs, duration: choice.key, source: "preset" as const };

export const initialClearAfter = (initial: ActiveCustomStatus | null): ClearAfter => {
  if (initial === null) return "today";

  return initial.until === null ? "forever" : KEEP_UNTIL;
};

export const clearAfterOptions = (keptUntil: number | null): ReadonlyArray<ClearAfter> =>
  keptUntil === null ? MEMBER_STATUS_DURATIONS : [KEEP_UNTIL, ...MEMBER_STATUS_DURATIONS];

export interface ClearAfterTimingOptions extends StatusClock {
  readonly clearAfter: ClearAfter;
  readonly keptUntil: number | null;
  readonly typedUntil: number | null;
}

export const clearAfterTiming = ({
  clearAfter,
  keptUntil,
  typedUntil,
  now,
  timeZone,
}: ClearAfterTimingOptions) =>
  Match.value(clearAfter).pipe(
    Match.when(KEEP_UNTIL, () => ({ until: keptUntil })),
    Match.when(TYPED_UNTIL, () => ({ until: typedUntil, source: "typed" as const })),
    Match.orElse((duration) => ({
      until: presetUntil({ duration, now, timeZone }),
      duration,
      source: "preset" as const,
    })),
  );
