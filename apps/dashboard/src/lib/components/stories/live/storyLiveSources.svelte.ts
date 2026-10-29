import type { StorySourceKind } from "@reintersect/effect/schema";
import { getStoryLiveSourcesQuery } from "$lib/components/stories/storyOpenQueries";
import { useZeroQuery } from "$lib/components/zero";
import { storyLivePage, storyLiveState, storyLiveToggle } from "./livePaging";

interface StoryLiveSourcesOptions {
  readonly storyId: string;
  readonly kind: StorySourceKind;
}

export const useStoryLiveSources = (options: () => StoryLiveSourcesOptions) => {
  let pages = $state(0);

  const query = useZeroQuery(() =>
    getStoryLiveSourcesQuery({ storyId: options().storyId, kind: options().kind, pages }),
  );
  const page = $derived(storyLivePage(query.current ?? [], pages));
  const more = $derived(page.more || (pages > 0 && !query.complete));
  const state = $derived(
    storyLiveState({
      count: page.rows.length,
      complete: query.complete,
      failed: query.error !== undefined,
    }),
  );
  const toggle = $derived(storyLiveToggle({ pages, more }));

  return {
    get rows() {
      return page.rows;
    },
    get state() {
      return state;
    },
    get toggle() {
      return toggle;
    },
    more: () => {
      pages += 1;
    },
    fewer: () => {
      pages = 0;
    },
    retry: () => query.refetch(),
  };
};
