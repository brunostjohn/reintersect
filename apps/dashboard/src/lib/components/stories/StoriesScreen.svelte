<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import { Option } from "effect";
  import { Debounced, ElementSize } from "runed";
  import { untrack } from "svelte";
  import { goto, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import StoriesBrief from "$lib/components/stories/brief/StoriesBrief.svelte";
  import { useStoriesBrief } from "$lib/components/stories/brief/storiesBriefData.svelte";
  import StoriesEmptyState from "$lib/components/stories/list/StoriesEmptyState.svelte";
  import StoriesList from "$lib/components/stories/list/StoriesList.svelte";
  import StoriesListSkeleton from "$lib/components/stories/list/StoriesListSkeleton.svelte";
  import StoriesTimeline from "$lib/components/stories/timeline/StoriesTimeline.svelte";
  import {
    TIMELINE_GUTTER_CLASS,
    TIMELINE_GUTTER_PADDING_CLASS,
  } from "$lib/components/stories/timeline/timelineLayout";
  import {
    rememberedSummaryHeight,
    rememberSummaryHeight,
  } from "$lib/components/stories/timeline/timelineSummaryReserve";
  import { useZeroMutation } from "$lib/components/zero";
  import StoriesHeader from "./StoriesHeader.svelte";
  import {
    storiesEmptyKind,
    storiesFilterFrom,
    storiesPhaseFrom,
    storiesQueryFrom,
    storiesSearchTerm,
    storyPath,
    withStoriesPhase,
    withStoriesQuery,
  } from "./storiesPage";
  import { useStoriesView } from "./storiesView.svelte";

  const SEARCH_DEBOUNCE_MS = 200;

  const SKELETON_DELAY_MS = 300;

  const SUMMARY_SLOT_CLASS =
    "shrink-0 px-[var(--timeline-gutter)] [&:has(>[data-stories-brief])]:pb-6 [&>[data-stories-brief]]:max-w-6xl";

  const summaryReserve = Option.getOrUndefined(rememberedSummaryHeight());

  let content = $state<HTMLElement | null>(null);
  let summarySlot = $state<HTMLElement | null>(null);
  let query = $state(untrack(() => storiesQueryFrom(page.url.searchParams)));
  let retryEpoch = $state(0);

  const size = new ElementSize(() => content);
  const summarySize = new ElementSize(() => summarySlot);
  const viewChoice = useStoriesView(() => size.width);
  const brief = useStoriesBrief();
  const debouncedQuery = new Debounced(() => query, SEARCH_DEBOUNCE_MS);
  const create = useZeroMutation(() => ({
    errorMessage: m.stories_create_failed(),
    mutator: mutators.stories.create,
    settlement: "authoritative",
    onSuccess: ({ storyId }) => goto(storyPath(storyId)),
  }));

  const filter = $derived(storiesFilterFrom(page.url.searchParams));
  const phase = $derived(storiesPhaseFrom(page.url.searchParams));
  const q = $derived(storiesSearchTerm(debouncedQuery.current));
  const view = $derived(viewChoice.current);
  const timeline = $derived(view === "timeline");
  const emptyKind = $derived(storiesEmptyKind({ view: filter, q, phase }));

  $effect(() => {
    if (!(timeline && brief.ready)) return;

    rememberSummaryHeight(summarySize.height);
  });

  const setQuery = (next: string) => {
    query = next;
    replaceState(withStoriesQuery(page.url, next), page.state);
  };

  const clearSearch = () => {
    setQuery("");
    debouncedQuery.setImmediately("");
  };

  const clearPhase = () => {
    void goto(withStoriesPhase(page.url, undefined), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };

  const startStory = () => {
    void create.mutate({
      storyId: createId(),
      createdAt: Date.now(),
      audience: { _tag: "workspace" },
      from: null,
    });
  };
</script>

{#snippet timelineEmpty()}
  <StoriesEmptyState
    kind={emptyKind}
    {query}
    onclearsearch={clearSearch}
    onclearphase={clearPhase}
  />
{/snippet}

{#snippet timelineError(retry: () => void)}
  <StoriesEmptyState kind="error" onaction={retry} />
{/snippet}

{#snippet summary()}
  <StoriesBrief sentences={brief.sentences} mentions={brief.mentions} written={brief.written} />
{/snippet}

<div
  class={cn(
    "pt-6 lg:pt-10",
    timeline ? "flex h-full min-h-0 flex-col" : "px-4 pb-16 sm:px-6 lg:px-8",
    timeline && TIMELINE_GUTTER_CLASS,
  )}
>
  <div
    bind:this={content}
    class={cn("flex w-full flex-col gap-6", timeline ? "min-h-0 flex-1" : "mx-auto max-w-6xl")}
  >
    <div class={cn(timeline && TIMELINE_GUTTER_PADDING_CLASS)}>
      <StoriesHeader
        {view}
        {filter}
        {phase}
        {query}
        creating={create.isPending}
        onview={viewChoice.choose}
        onquerychange={setQuery}
        oncreate={startStory}
      />
    </div>

    <div
      class={cn("relative", timeline && "flex min-h-96 flex-1 flex-col")}
      aria-busy={!brief.ready}
    >
      {#if !(brief.ready || timeline)}
        <div class="absolute inset-x-0 top-0 -mx-3">
          <DelayedShow delayMs={SKELETON_DELAY_MS}>
            <StoriesListSkeleton />
          </DelayedShow>
        </div>
      {/if}

      <div
        class={cn(
          "flex flex-col",
          timeline ? "min-h-0 flex-1" : "gap-6",
          !brief.ready && "invisible",
        )}
      >
        {#if timeline}
          <div bind:this={summarySlot} class={SUMMARY_SLOT_CLASS} data-stories-summary-slot="">
            {#if brief.ready}
              {@render summary()}
            {:else if summaryReserve !== undefined}
              <div aria-hidden="true" style:height="{summaryReserve}px"></div>
            {/if}
          </div>
          <StoriesTimeline
            view={filter}
            {q}
            {phase}
            pending={!brief.ready && summaryReserve !== undefined}
            emptyState={timelineEmpty}
            errorState={timelineError}
            class="min-h-0 flex-1"
          />
        {:else}
          {#if brief.ready}
            {@render summary()}
          {/if}
          {#if view === "list"}
            <StoriesList
              {filter}
              {q}
              {phase}
              {query}
              {retryEpoch}
              onretry={() => (retryEpoch += 1)}
              onclearsearch={clearSearch}
              onclearphase={clearPhase}
            />
          {/if}
        {/if}
      </div>
    </div>
  </div>
</div>
