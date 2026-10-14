import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { setContext } from "svelte";

export const STORY_ZERO_SESSION = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

export const STORY_COMPLETE = { type: "complete" as const };
export const STORY_UNKNOWN = { type: "unknown" as const };
export const STORY_ERRORED = {
  type: "error" as const,
  error: { message: "The sync connection dropped", name: "QueryError" },
};

interface StoryZeroResult {
  readonly current: unknown;
  readonly details: typeof STORY_COMPLETE | typeof STORY_UNKNOWN | typeof STORY_ERRORED;
}

interface StoryZeroOverrides {
  readonly current?: unknown;
  readonly mutate?: () => void;
}

export const provideStoryZero = (result: () => StoryZeroResult, overrides?: StoryZeroOverrides) =>
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    tryMutate: () => undefined,
    materialize: () => ({
      get current() {
        return result().current;
      },
      get details() {
        return result().details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    ...overrides,
  });
