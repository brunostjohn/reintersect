import { setContext } from "svelte";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

export const COMPLETE = { type: "complete" as const };
export const UNKNOWN = { type: "unknown" as const };
export const ERRORED = {
  type: "error" as const,
  error: { message: "The sync connection dropped", name: "QueryError" },
};

export interface StoryZeroView {
  readonly current: unknown;
  readonly details: unknown;
}

type StoryZeroViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

const STORY_SESSION = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

export const setStoryZero = (viewFor: StoryZeroViewFor) => {
  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => ({
    get current() {
      return viewFor(queryName, args).current;
    },
    get details() {
      return viewFor(queryName, args).details;
    },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize,
    mutate: () => undefined,
  });
};
