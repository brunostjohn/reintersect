import type { QueryClient } from "@tanstack/svelte-query";
import { Duration } from "effect";
import { eq } from "$lib/effect";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { requestStoryViewSnapshot } from "$lib/stories/collab/storySnapshot";

export const STORY_PROJECTION_TTL = Duration.seconds(10);

export interface StoryProjectionTarget {
  readonly memberId: string;
  readonly storyId: string;
}

export const storyProjectionKey = ({ memberId, storyId }: StoryProjectionTarget) => [
  "stories",
  "projection",
  memberId,
  storyId,
];

export const storyProjectionQuery = (target: StoryProjectionTarget) =>
  eq.queryOptions({
    queryKey: storyProjectionKey(target),
    queryFn: () => requestStoryViewSnapshot(target.storyId),
    staleTime: Duration.toMillis(STORY_PROJECTION_TTL),
    gcTime: Duration.toMillis(STORY_PROJECTION_TTL),
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    retry: false,
    meta: UNPERSISTED_QUERY_META,
  });

export interface PrefetchStoryProjectionOptions extends StoryProjectionTarget {
  readonly queryClient: QueryClient;
}

export const prefetchStoryProjection = ({
  queryClient,
  ...target
}: PrefetchStoryProjectionOptions) => queryClient.prefetchQuery(storyProjectionQuery(target));
