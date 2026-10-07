<script lang="ts">
  import type {
    Mentionable,
    MentionNodeAttrs,
    MentionSuggestionItem,
  } from "@reintersect/tiptap/isomorphic";
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  // biome-ignore lint/correctness/noUnusedImports: Svelte's attach directive references syncShimmerPhase.
  import { COMPACT_MENU_CONTENT_CLASS, Command, cn, syncShimmerPhase } from "@reintersect/ui";
  import { onDestroy } from "svelte";
  import { useSuggestionState } from "#svelte/editor/editorExtensions/suggestionState.svelte.ts";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import MentionVisual from "./MentionVisual.svelte";
  import { useOptionalMentionPinnedItems } from "./pinnedItems";
  import { useMentionAdapter } from "./searchContext";
  import { highlightSubsequence, MentionSuggestionState } from "./suggestionState.svelte";

  // SelectedItem is the node-attrs shape: the base `command` spreads it straight
  // into the inserted mention node's attrs, so we map item -> attrs here.
  const { query, command, editor }: SuggestionProps<MentionSuggestionItem, MentionNodeAttrs> =
    $props();

  const {
    conversationMentions,
    getDefaultItems,
    instant,
    onMentionInserted,
    onSelect,
    resolveItem,
    search,
  } = useMentionAdapter();
  const suggestionState = useSuggestionState();
  const pinned = useOptionalMentionPinnedItems();

  // null = "All". Tab cycles forward through these, Shift+Tab backward; the tabs are also clickable.
  const BASE_TABS: { label: string; value: Mentionable | null }[] = [
    { label: m.common_labels_all(), value: null },
    { label: m.common_labels_people(), value: "person" },
    { label: m.common_labels_circles(), value: "circle" },
    { label: m.mentions_suggestion_tab_posts(), value: "post" },
  ];
  const AGENT_TAB = {
    label: m.mentions_suggestion_tab_agents(),
    value: "agentConversation",
  } as const;

  const TABS = $derived(conversationMentions?.enabled ? [...BASE_TABS, AGENT_TAB] : BASE_TABS);
  const TYPE_CYCLE: (Mentionable | null)[] = $derived(TABS.map((tab) => tab.value));
  const state = new MentionSuggestionState({ pinned });

  // Flag the popup as open so the composer doesn't submit on Enter while open.
  $effect(() => {
    const suggestionId = `${editor.commands.getEditorId()}-mention`;
    suggestionState.attachSuggestion(suggestionId, true);
    return () => suggestionState.detachSuggestion(suggestionId);
  });

  $effect(() => state.runSearch(query, search, getDefaultItems, instant));

  const lifetime = new AbortController();

  onDestroy(() => lifetime.abort());

  interface InsertOptions {
    readonly picked: MentionSuggestionItem;
    readonly inserted: MentionSuggestionItem;
    readonly selectedQuery: string;
  }

  const insert = ({ picked, inserted, selectedQuery }: InsertOptions) => {
    command({
      id: inserted.id,
      text: inserted.text,
      itemType: inserted.type,
      emoji: inserted.emoji,
      contextLabel: inserted.contextLabel,
    });
    onMentionInserted?.(inserted.type);
    onSelect?.(picked, selectedQuery);

    const pinnedItem = pinned?.items.find(
      (candidate) => candidate.type === picked.type && candidate.id === picked.id,
    );

    if (pinnedItem) pinned?.onInserted?.(pinnedItem, "picked");
  };

  const choose = (item: MentionSuggestionItem) => {
    if (state.heldKey !== null) return;

    const selectedQuery = query;
    const resolving = resolveItem?.(item);

    if (resolving === undefined) {
      insert({ picked: item, inserted: item, selectedQuery });
      return;
    }

    state.hold(item);
    void resolving
      .catch(() => undefined)
      .then((resolved) => {
        state.release();

        if (resolved === undefined || lifetime.signal.aborted) return;

        insert({ picked: item, inserted: resolved, selectedQuery });
      });
  };

  const selectActive = () => {
    const item = state.items[state.activeIndex];

    if (item) choose(item);
  };

  export const onKeyDown = ({ event }: SuggestionKeyDownProps): boolean =>
    state.handleKeyDown(event, TYPE_CYCLE, selectActive);
</script>

<div
  data-vaul-no-drag
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex w-[min(22rem,calc(100vw-1rem))] min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] max-h-[var(--suggestion-available-height,24rem)] flex-col overflow-hidden")}
  aria-label={m.mentions_suggestion_label()}
>
  <div class="flex shrink-0 items-center gap-1 px-1 py-1.5">
    <div class="flex items-center gap-1">
      {#each TABS as tab (tab.label)}
        <button
          type="button"
          onmousedown={(event) => event.preventDefault()}
          onclick={() => {
            state.typeFilter = tab.value;
          }}
          class={cn(
            "rounded-md px-2 py-1 text-[0.7rem] font-medium transition-[background-color,color,box-shadow]",
            state.typeFilter === tab.value
              ? "bg-muted/70 text-primary"
              : "text-muted-foreground hover:bg-muted/40 hover:text-primary",
          )}
          aria-pressed={state.typeFilter === tab.value}
        >
          {tab.label}
        </button>
      {/each}
    </div>
  </div>

  <Command.Root
    shouldFilter={false}
    disablePointerSelection
    value={state.selectedValue}
    class="h-auto min-h-0 bg-transparent text-primary"
  >
    <SuggestionScrollArea class="max-h-72">
      <Command.List
        bind:ref={state.listElement}
        data-testid="mention-suggestion-list"
        aria-busy={state.loading}
        class="max-h-none overflow-visible p-0.5 pt-1"
      >
        {#if state.items.length === 0 && state.loading}
          <div
            class="space-y-1 p-1.5"
            aria-label={m.mentions_suggestion_searching()}
            {@attach syncShimmerPhase}
          >
            {#each Array(3) as _, index (index)}
              <div class="flex items-center gap-2.5 rounded-lg px-2 py-2">
                <span class="bg-muted shimmer-block size-7 rounded-md"></span>
                <span class="bg-muted shimmer-block h-3.5 flex-1 rounded"></span>
                <span class="bg-muted shimmer-block h-4 w-10 rounded"></span>
              </div>
            {/each}
          </div>
        {:else if state.failed && state.items.length === 0}
          {@render searchUnavailable("px-4 py-6")}
        {:else}
          {#if state.items.length === 0}
            <Command.Empty class="px-4 py-7 text-center">
              <SearchX class="text-muted-foreground mx-auto mb-2 size-5" />
              {#if query.trim().length < 1}
                <p class="text-sm font-medium">{m.mentions_suggestion_empty()}</p>
                <p class="text-muted-foreground mt-1 text-xs">
                  {m.mentions_suggestion_empty_description()}
                </p>
              {:else}
                <p class="text-sm font-medium">
                  {m.common_feedback_no_matches_for({ query: query.trim() })}
                </p>
                <p class="text-muted-foreground mt-1 text-xs">
                  {m.mentions_suggestion_no_matches_description()}
                </p>
              {/if}
            </Command.Empty>
          {/if}
          {#each state.items as item (`${item.type}:${item.id}`)}
            <Command.Item
              value={`${item.type}:${item.id}`}
              data-mention-id={item.id}
              data-mention-type={item.type}
              aria-busy={state.isHeld(item) || undefined}
              onSelect={() => choose(item)}
              onmousedown={(event) => event.preventDefault()}
              onpointermove={(event) => { if (event.pointerType === "mouse") state.setActiveItem(item); }}
              class="group/mention flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-2 text-primary transition-colors aria-selected:bg-muted/50"
            >
              <MentionVisual
                id={item.id}
                itemType={item.type}
                text={item.text}
                imageUrl={item.imageUrl}
                emoji={item.emoji}
              />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium leading-tight">
                  {#each highlightSubsequence(item.text, query) as part, index (index)}
                    <span class:text-foreground={part.matched} class:font-bold={part.matched}
                      >{part.character}</span
                    >
                  {/each}
                </p>
                {#if item.subtitle}
                  <p class="text-muted-foreground truncate text-xs leading-tight">
                    {item.subtitle}
                  </p>
                {/if}
              </div>
            </Command.Item>
          {/each}
          {#if state.failed}
            {@render searchUnavailable("border-t border-border/60 mt-1 px-4 py-3")}
          {/if}
        {/if}
      </Command.List>
    </SuggestionScrollArea>
  </Command.Root>
</div>

{#snippet searchUnavailable(className: string)}
  <div class={cn("text-center", className)}>
    <p class="text-sm font-medium">{m.common_feedback_search_unavailable()}</p>
    <p class="text-muted-foreground mt-1 text-xs">
      {m.common_feedback_keep_typing_or_try_again()}
    </p>
  </div>
{/snippet}
