<script module lang="ts">
  const SEARCH_DEBOUNCE_MS = 150;

  const ITEM_CLASS =
    "gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10";
</script>

<script lang="ts">
  import type { StoryMergeTarget } from "./types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import { m } from "@reintersect/copy/messages";
  import { Button, Command, cn, ResponsiveDialog } from "@reintersect/ui";
  import { Array } from "effect";
  import { Debounced } from "runed";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives";
  import { getStoriesPageQuery, storiesSearchTerm } from "$lib/components/stories/storiesPage";
  import { storyDisplayTitle } from "$lib/components/stories/storyTitle";
  import { useZeroQuery } from "$lib/components/zero";
  import { STORY_MERGE_QUERY_LIMIT, storyMergeOptions } from "./storyMerge";

  interface Props {
    open: boolean;
    storyId: string;
    title: string;
    refused: ReadonlyArray<string>;
    pending: boolean;
    onmerge: (target: StoryMergeTarget) => void;
  }

  let { open = $bindable(), storyId, title, refused, pending, onmerge }: Props = $props();

  let query = $state("");
  let chosen = $state<StoryMergeTarget | null>(null);

  const search = new Debounced(() => storiesSearchTerm(query), SEARCH_DEBOUNCE_MS);
  const results = useZeroQuery(
    () =>
      open
        ? getStoriesPageQuery({
            view: "live",
            q: search.current,
            dir: "backward",
            limit: STORY_MERGE_QUERY_LIMIT,
            start: null,
          })
        : undefined,
    { ttl: "1m" },
  );

  const options = $derived(storyMergeOptions({ rows: results.current ?? [], storyId }));
  const failed = $derived(results.error !== undefined && options.length === 0);
  const known = $derived(results.complete || options.length > 0);
  const refusedChoice = $derived(
    chosen !== null && Array.contains(refused, chosen.id) ? chosen : null,
  );
  const confirming = $derived(chosen !== null && refusedChoice === null ? chosen : null);

  const choose = (id: string, rowTitle: string) => {
    chosen = { id, title: storyDisplayTitle(rowTitle) };
  };

  const reset = (next: boolean) => {
    if (next) return;

    chosen = null;
    query = "";
  };
</script>

<ResponsiveDialog.Root bind:open onOpenChange={reset} drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="flex max-h-[min(36rem,85dvh)] flex-col gap-0 p-0 sm:max-w-md sm:rounded-xl"
  >
    {#if confirming}
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-3 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base [overflow-wrap:anywhere]">
          {m.stories_page_merge_confirm_title({ target: confirming.title })}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-pretty text-[13px] leading-5">
          {m.stories_page_merge_confirm_body({ story: title, target: confirming.title })}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <ResponsiveDialog.Footer
        class="items-center gap-2 p-5 pt-3 sm:justify-end"
        drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <Button variant="ghost" disabled={pending} onclick={() => (chosen = null)}>
          {m.common_actions_back()}
        </Button>
        <Button disabled={pending} onclick={() => onmerge(confirming)} data-story-merge-confirm="">
          {m.stories_page_merge_confirm()}
        </Button>
      </ResponsiveDialog.Footer>
    {:else}
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-3 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.stories_page_merge_into()}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-[13px] leading-5">
          {m.stories_page_merge_description()}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      {#if refusedChoice}
        <p
          class="m-0 mx-5 mb-3 text-pretty rounded-lg bg-muted/50 px-3 py-2 text-[13px] leading-5 text-foreground/80"
          role="alert"
          data-story-merge-refused={refusedChoice.id}
        >
          {m.stories_page_merge_refused({ target: refusedChoice.title })}
        </p>
      {/if}

      <Command.Root
        label={m.stories_page_merge_search_label()}
        shouldFilter={false}
        disableInitialScroll
        class="min-h-0 flex-1 rounded-none bg-transparent text-primary"
        data-story-merge-picker=""
      >
        <div
          class="border-t border-border/70 [&_[data-command-input-wrapper]]:border-border/70 [&_[data-command-input-wrapper]]:px-3"
        >
          <Command.Input
            bind:value={query}
            placeholder={m.stories_page_merge_search()}
            class="h-10 md:text-[13px]"
          />
        </div>

        <Command.List
          class="h-72 max-h-none overflow-y-auto overscroll-contain p-2 max-md:h-[min(18rem,45dvh)]"
          aria-busy={!(known || failed)}
        >
          {#each options as option (option.id)}
            {@const optionRefused = Array.contains(refused, option.id)}
            {@const untitled = option.title.trim().length === 0}
            <Command.Item
              value={option.id}
              disabled={optionRefused}
              onSelect={() => choose(option.id, option.title)}
              class={ITEM_CLASS}
              data-story-merge-option={option.id}
            >
              <span
                class="flex size-4 shrink-0 items-center justify-center text-[13px] leading-none"
                aria-hidden="true"
              >
                {#if option.emoji}
                  {option.emoji}
                {:else}
                  <BookOpenText class="size-3.5 text-muted-foreground" />
                {/if}
              </span>
              <span
                class={cn(
                  "min-w-0 flex-1 truncate",
                  untitled && "text-muted-foreground",
                  !untitled && option.titleSource === "machine" && MACHINE_TITLE_TONE,
                )}
              >
                {storyDisplayTitle(option.title)}
              </span>
              {#if optionRefused}
                <span class="shrink-0 text-[11px] text-muted-foreground">
                  {m.stories_page_merge_refused_row()}
                </span>
              {/if}
            </Command.Item>
          {/each}

          {#if failed}
            <p
              class="m-0 flex items-center justify-center gap-2 px-3 py-6 text-[13px] text-muted-foreground"
              role="alert"
            >
              {m.stories_load_failed()}
              <button
                type="button"
                class="rounded-md px-1.5 font-medium text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onclick={() => results.refetch()}
              >
                {m.common_actions_try_again()}
              </button>
            </p>
          {:else if known && options.length === 0}
            <p class="m-0 px-3 py-6 text-center text-[13px] text-muted-foreground">
              {search.current === undefined
                ? m.stories_page_merge_empty()
                : m.stories_no_results({ query: search.current })}
            </p>
          {/if}
        </Command.List>
      </Command.Root>
    {/if}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
