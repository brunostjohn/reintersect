import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export type ViewStoryState = "populated" | "empty" | "loading" | "error";

export const storyListView = (state: ViewStoryState, rows: ReadonlyArray<unknown>) => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };
  if (state === "empty") return { current: [], details: COMPLETE };

  return { current: rows, details: COMPLETE };
};

export const STORY_MISSING = { current: undefined, details: COMPLETE };
