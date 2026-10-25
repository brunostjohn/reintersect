import type { CallAwayState } from "$lib/components/calls/types";
import { getContext, setContext } from "svelte";

export interface StageAway {
  readonly away: CallAwayState | null;
  comeBack(): void;
}

const STAGE_AWAY_KEY = Symbol("stage-away");

export const provideStageAway = (stageAway: StageAway) => setContext(STAGE_AWAY_KEY, stageAway);

export const useStageAway = () => getContext<StageAway | undefined>(STAGE_AWAY_KEY);

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export const comeBackOnInteraction = (stageAway: StageAway, event: Event) => {
  if (stageAway.away === null) return;
  if (event instanceof KeyboardEvent && MODIFIER_KEYS.has(event.key)) return;

  stageAway.comeBack();
};
