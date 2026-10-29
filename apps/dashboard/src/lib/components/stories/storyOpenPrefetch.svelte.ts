import { usePrefetch } from "@reintersect/zero-svelte";
import { useQueryClient } from "@tanstack/svelte-query";
import { getContext, setContext } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { prefetchStoryProjection } from "$lib/components/stories/document/storyProjectionCache";
import { SlotIntent } from "$lib/prefetches/slotIntent.svelte";
import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
import { storyOpenQueries } from "./storyOpenQueries";

const STORY_OPEN_INTENT_KEY = Symbol("story-open-intent");

export type StoryOpenIntent = SlotIntent<string>;

export const useStoryOpenPrefetch = (storyId: () => string | undefined) => {
  const queryClient = useQueryClient();
  const auth = useAuthContext();

  const target = $derived(storyId());
  const open = $derived(
    target === undefined ? undefined : storyOpenQueries({ storyId: target, now: Date.now() }),
  );

  usePrefetch(() => ({ queries: open?.story, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.phaseChanges, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.reactions, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.guidance, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.settled, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.history, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.runs, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.activity, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.conversations, ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({ queries: open?.decisions, ttl: INTENT_PREFETCH_TTL }));

  $effect(() => {
    if (target === undefined) return;

    void prefetchStoryProjection({ queryClient, memberId: auth.memberId, storyId: target });
  });
};

export const provideStoryOpenPrefetch = () => {
  const intent = new SlotIntent<string>((storyId) => storyId);

  useStoryOpenPrefetch(() => intent.target ?? undefined);

  return setContext(STORY_OPEN_INTENT_KEY, intent);
};

export const useStoryOpenIntent = () =>
  getContext<StoryOpenIntent | undefined>(STORY_OPEN_INTENT_KEY);
