import type { StoryViewSnapshot } from "@reintersect/backend/client";
import type { StoryProjectionTarget } from "./storyProjectionCache";
import { createQuery, useQueryClient } from "@tanstack/svelte-query";
import { untrack } from "svelte";
import { storyProjectionKey, storyProjectionQuery } from "./storyProjectionCache";

const UNAVAILABLE_TAGS: ReadonlySet<string> = new Set([
  "StoryNotFoundError",
  "StoryLeakRefusedError",
]);

export interface UseStoryProjectionOptions {
  readonly target: () => StoryProjectionTarget;
  readonly known: () => boolean;
}

export const useStoryProjection = ({ target, known }: UseStoryProjectionOptions) => {
  const queryClient = useQueryClient();
  const query = createQuery(() => storyProjectionQuery(target()));

  const failure = $derived.by(() => {
    const { error } = query;

    return error?._tag === "EffectQueryFailure" ? error.failure._tag : undefined;
  });
  const status = $derived.by(() => {
    if (query.data !== undefined) return "ready";
    if (query.error === null) return "loading";
    if (failure !== undefined && UNAVAILABLE_TAGS.has(failure)) return "unavailable";

    return "error";
  });
  const missing = $derived(query.data === undefined && failure === "StoryNotFoundError");
  const askedAgain = new Set<string>();

  $effect(() => {
    if (!(missing && known())) return;

    const { memberId, storyId } = target();
    const key = `${memberId}:${storyId}`;

    if (askedAgain.has(key)) return;

    askedAgain.add(key);
    untrack(() => void query.refetch());
  });

  return {
    get snapshot() {
      return query.data;
    },
    get status() {
      return status;
    },
    get updatedAt() {
      return query.dataUpdatedAt;
    },
    retry: () => {
      void query.refetch();
    },
    reload: () => {
      void queryClient.resetQueries({ queryKey: storyProjectionKey(target()), exact: true });
    },
    write: (snapshot: StoryViewSnapshot) => {
      queryClient.setQueryData(storyProjectionKey(target()), snapshot);
    },
  };
};
