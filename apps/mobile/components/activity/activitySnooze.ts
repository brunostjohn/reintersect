import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { WhenChoice } from "@/components/time/types";
import type { ActivitySnoozeChoice } from "./types";
import { snoozeUntil } from "@reintersect/effect/schema";
import { Match, Option } from "effect";

export interface SnoozeArgsOptions {
  readonly id: string;
  readonly choice: ActivitySnoozeChoice;
  readonly now: number;
  readonly timeZone: string | null;
}

export const snoozeArgs = ({ id, choice, now, timeZone }: SnoozeArgsOptions) =>
  Match.value(choice).pipe(
    Match.discriminatorsExhaustive("source")({
      preset: ({ preset }) => ({
        id,
        preset,
        until: Option.getOrNull(snoozeUntil({ preset, now, timeZone })),
      }),
      typed: ({ until }) => ({ id, preset: null, until }),
    }),
  );

export const snoozeChoiceOf = (choice: WhenChoice<ActivitySnoozePreset>): ActivitySnoozeChoice =>
  choice.source === "typed"
    ? { source: "typed", until: choice.untilMs }
    : { source: "preset", preset: choice.key };
