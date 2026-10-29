import type { ReplayState } from "#evals/stories/themes/types";
import type { CascadeUnit } from "#stories/assign/types";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, HashMap, Option } from "effect";

export interface RecordSourceGatesOptions {
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

export const replaySourceKey = (storyId: string, unitKey: string) => `${storyId}|${unitKey}`;

export const recordSourceGates = (
  state: ReplayState,
  { storyId, units }: RecordSourceGatesOptions,
): ReplayState => ({
  ...state,
  sourceGates: Array.reduce(units, state.sourceGates, (gates, { unitKey, gate }) =>
    HashMap.set(
      gates,
      replaySourceKey(storyId, unitKey),
      Option.getOrElse(gate, () => STORY_UNGATED_KEY),
    ),
  ),
});
