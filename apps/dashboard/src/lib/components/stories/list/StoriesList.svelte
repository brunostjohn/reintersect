<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { StoryListView, StoryPageRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { storyUnread } from "@reintersect/zero/helpers";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import { Option } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    getStoriesPageQuery,
    getStoryRowQuery,
    STORIES_PAGE_SIZE,
    type StoryStartRow,
    storiesEmptyKind,
    toStoryStartRow,
  } from "$lib/components/stories/storiesPage";
  import { provideStoryOpenPrefetch } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import { useStoryReader } from "$lib/components/stories/storyUnread.svelte";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import StoriesEmptyState from "./StoriesEmptyState.svelte";
  import StoriesListMenu from "./StoriesListMenu.svelte";
  import StoriesListSkeleton from "./StoriesListSkeleton.svelte";
  import StoryOutsidePersonReader from "./StoryOutsidePersonReader.svelte";
  import StoryPersonReader from "./StoryPersonReader.svelte";
  import StoryRow from "./StoryRow.svelte";
  import { useStoryRowActions } from "./storyRowActions.svelte";
  import { StoryRowReads } from "./storyRowReads.svelte";

  interface Props {
    filter: StoryListView;
    q: string | undefined;
    phase?: StoryPhase;
    query: string;
    retryEpoch: number;
    onretry: () => void;
    onclearsearch: () => void;
    onclearphase?: () => void;
  }

  const STORY_ROW_ITEM_SIZE = 60;

  const HELD_SKELETON_DELAY_MS = 300;

  const QUERY_TTL = "5m";

  const { filter, q, phase, query, retryEpoch, onretry, onclearsearch, onclearphase }: Props =
    $props();

  const auth = useAuthContext();
  const appShell = useAppShellContext();
  const reader = useStoryReader();

  provideFacehashDetail("light");
  provideStoryOpenPrefetch();

  let controller = $state.raw<ZeroVirtualListController<StoryPageRow, StoryStartRow>>();

  const rowReads = new StoryRowReads({
    rows: () => controller?.loadedRows ?? [],
    viewerId: () => auth.memberId,
  });
  const actions = useStoryRowActions({ remove: (storyId) => controller?.remove([storyId]) });

  const emptyKind = $derived(storiesEmptyKind({ view: filter, q, phase }));

  const unreadOf = (story: StoryPageRow) =>
    Option.exists(reader.current, (known) => storyUnread({ story, reader: known }));
</script>

{#each rowReads.personIds as memberId (memberId)}
  <StoryPersonReader reads={rowReads.people} {memberId} viewerId={auth.memberId} />
{/each}

{#each rowReads.outsideIds as personId (personId)}
  <StoryOutsidePersonReader reads={rowReads.outside} {personId} />
{/each}

<StoriesListMenu
  {filter}
  ondismiss={actions.dismiss}
  onrestore={actions.restore}
  onretry={actions.retry}
>
  {#snippet children(menuProps)}
    <div {...menuProps} class="-mx-3">
      <ZeroVirtualList
        bind:controller
        getScrollElement={() => appShell.mainContent}
        historyKey={`stories-${auth.memberId}-${filter}-${phase ?? ""}-${q ?? ""}`}
        listContextParams={{ memberId: auth.memberId, filter, phase, q, retryEpoch }}
        getPageQuery={({ limit, start, dir }) => ({
          query: getStoriesPageQuery({ view: filter, q, phase, dir, limit, start }),
          options: { ttl: QUERY_TTL },
        })}
        getSingleQuery={({ id }) => ({
          query: getStoryRowQuery({ view: filter, q, phase, id }),
          options: { ttl: QUERY_TTL },
        })}
        toStartRow={toStoryStartRow}
        getRowKey={({ id }) => id}
        hiddenRowKeys={rowReads.held}
        pageSize={STORIES_PAGE_SIZE}
        itemSize={STORY_ROW_ITEM_SIZE}
      >
        {#snippet children(story, _index, previous)}
          <StoryRow
            {story}
            chip={rowReads.chipFor(story)}
            faces={rowReads.facesFor(story)}
            {previous}
            unread={unreadOf(story)}
            onretry={actions.retry}
            ondismiss={actions.dismiss}
          />
        {/snippet}

        {#snippet listSkeleton()}
          <StoriesListSkeleton />
        {/snippet}

        {#snippet edgeIndicator()}
          <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
        {/snippet}

        {#snippet error(_error)}
          <StoriesEmptyState kind="error" onaction={onretry} />
        {/snippet}

        {#snippet empty()}
          {#if rowReads.held.size > 0}
            <DelayedShow delayMs={HELD_SKELETON_DELAY_MS}>
              <StoriesListSkeleton />
            </DelayedShow>
          {:else}
            <StoriesEmptyState kind={emptyKind} {query} {onclearsearch} {onclearphase} />
          {/if}
        {/snippet}
      </ZeroVirtualList>
    </div>
  {/snippet}
</StoriesListMenu>
