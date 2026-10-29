import type { StoryPhase } from "@reintersect/effect/schema";
import { Duration } from "effect";

export const STORY_QUIET_AFTER = Duration.days(14);

export const STORY_QUIET_SWEEP_LIMIT = 100;

export const STORY_OPEN_PHASES: ReadonlyArray<StoryPhase> = ["discussing", "waiting", "doing"];

export const STORY_WAKE_PHASE = "discussing" satisfies StoryPhase;
