import type { PartActivity, PartActivityIcon } from "$lib/components/agents/parts/activity";
import type { CodingLabelSegment } from "$lib/components/agents/parts/codingLabels";
import type { HarnessStepPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { BAN_ICON } from "$lib/components/agents/parts/activity";

export type StepPhase = "running" | "settled" | "failed" | "declined" | "stopped";

export const TOOL_ICON = { type: "tools" } as const;

export const SUBAGENT_ICON = { type: "bot" } as const;

export const TERMINAL_ICON = { type: "terminal" } as const;

export const SEARCH_ICON = { type: "search" } as const;

export const GLOBE_ICON = { type: "globe" } as const;

export const EYE_ICON = { type: "eye" } as const;

export const phaseOf = ({ state, stopped }: HarnessStepPart) =>
  stopped === true
    ? "stopped"
    : Match.value(state).pipe(
        Match.when("output-available", (): StepPhase => "settled"),
        Match.when("output-error", (): StepPhase => "failed"),
        Match.when("output-denied", (): StepPhase => "declined"),
        Match.orElse((): StepPhase => "running"),
      );

export const activityOf = (
  icon: PartActivityIcon,
  labelParts: ReadonlyArray<CodingLabelSegment>,
): PartActivity => ({
  icon,
  label: labelParts.map(({ text }) => text).join(""),
  labelParts,
});

export const DECLINED: PartActivity = { icon: BAN_ICON, label: m.agents_activity_step_declined() };
