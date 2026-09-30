import type { CallAwayState } from "$lib/components/calls/types";
import { getContext, setContext } from "svelte";

export interface StageAway {
  readonly away: CallAwayState | null;
  comeBack(): void;
}

const STAGE_AWAY_KEY = Symbol("stage-away");

export const provideStageAway = (stageAway: StageAway) => setContext(STAGE_AWAY_KEY, stageAway);

export const useStageAway = () => getContext<StageAway | undefined>(STAGE_AWAY_KEY);
