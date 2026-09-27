import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { setContext } from "svelte";

export const STORY_MEMBER_ID = "member-story";

export const COMPLETE = { type: "complete" as const };
export const UNKNOWN = { type: "unknown" as const };

export interface StoryZeroView {
  readonly current: unknown;
  readonly details: unknown;
}

export type StoryZeroViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

const STORY_SESSION = {
  memberId: STORY_MEMBER_ID,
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
  });
};
