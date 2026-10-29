<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { StoryListView } from "@reintersect/zero";
  import type { StoriesView } from "./storiesView.svelte";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { ToggleGroup } from "@reintersect/ui";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
  import { Schema } from "effect";
  import NewStoryMenu from "$lib/components/stories/thread/NewStoryMenu.svelte";
  import StoriesFilterMenu from "./StoriesFilterMenu.svelte";
  import StoriesPhaseMenu from "./StoriesPhaseMenu.svelte";
  import { STORIES_VIEWS, StoriesViewSchema } from "./storiesView.svelte";

  interface Props {
    view: StoriesView | undefined;
    filter: StoryListView;
    phase: StoryPhase | undefined;
    query: string;
    creating: boolean;
    onview: (view: StoriesView) => void;
    onquerychange: (query: string) => void;
    oncreate: () => void;
  }

  const TYPING_TAGS = ["INPUT", "TEXTAREA", "SELECT"];

  const { view, filter, phase, query, creating, onview, onquerychange, oncreate }: Props = $props();

  const isStoriesView = Schema.is(StoriesViewSchema);

  let searchInput = $state<HTMLInputElement | null>(null);

  const chooseView = (value: string) => {
    if (isStoriesView(value)) onview(value);
  };

  const focusSearch = (event: KeyboardEvent) => {
    const { target } = event;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable || TYPING_TAGS.includes(target.tagName));

    if (event.key !== "/" || typing || event.metaKey || event.ctrlKey) return;

    event.preventDefault();
    searchInput?.focus();
  };
</script>

<svelte:window onkeydown={focusSearch} />

<div class="@container/stories-head">
  <header class="flex flex-wrap items-center gap-x-2 gap-y-3 @[54rem]/stories-head:flex-nowrap">
    <h1 class="mr-auto min-w-0 truncate text-2xl font-semibold tracking-tight">
      {m.stories_title()}
    </h1>
    <ToggleGroup.Root
      type="single"
      bind:value={() => view ?? "", chooseView}
      aria-label={m.stories_view_label()}
      class="grid shrink-0 grid-cols-2 gap-0.5 rounded-lg bg-muted/[0.72] p-0.5"
    >
      {#each STORIES_VIEWS as option (option)}
        <ToggleGroup.Item
          value={option}
          class="h-7 min-w-0 rounded-md border border-transparent px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-transparent hover:text-foreground focus-visible:ring-offset-0 data-[state=on]:border-border/70 data-[state=on]:bg-background data-[state=on]:text-foreground dark:data-[state=on]:bg-muted-foreground/25 [@media(pointer:coarse)]:h-8"
          data-stories-view={option}
        >
          {m.stories_view_option({ view: option })}
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
    <StoriesFilterMenu {filter} />
    <StoriesPhaseMenu {phase} />
    <div
      class="order-last flex h-9 w-full items-center gap-2 rounded-md border border-border/70 px-2.5 focus-within:ring-2 focus-within:ring-ring @[54rem]/stories-head:order-none @[54rem]/stories-head:h-8 @[54rem]/stories-head:w-64 @[54rem]/stories-head:shrink-0"
    >
      <Search class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        bind:this={searchInput}
        type="search"
        value={query}
        maxlength={SEARCH_TERM_MAX_LENGTH}
        placeholder={m.stories_search_label()}
        aria-label={m.stories_search_label()}
        class="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13px]"
        oninput={(event) => onquerychange(event.currentTarget.value)}
      >
    </div>
    <NewStoryMenu {creating} {oncreate} />
  </header>
</div>
