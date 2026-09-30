<script lang="ts">
  import type { LinearIssueSearchFilter, LinearReferenceDetails } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { makeExternalReferenceNode } from "@reintersect/tiptap/isomorphic";
  import { buttonVariants, COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
  import LinearSearchResults from "./LinearSearchResults.svelte";
  import { linearReferenceId, recordReferencePick } from "./referenceFrecency";
  import SearchShimmer from "./SearchShimmer.svelte";
  import { linearSearchQuery } from "./searchQueries";
  import { useLinearIssueSearch } from "./useLinearIssueSearch.svelte.ts";
  import {
    cycleFilter,
    useReferenceSearchSelection,
  } from "./useReferenceSearchSelection.svelte.ts";

  interface Props {
    editor: Editor;
    range: Range;
    adapter: ExternalReferenceAdapter;
    query: string;
    dismiss: () => void;
    filter?: LinearIssueSearchFilter;
  }

  let { editor, range, adapter, query, dismiss, filter = $bindable("all") }: Props = $props();

  const scope = untrack(() => adapter.scopeKey());
  const menuId = $props.id();
  const filters: ReadonlyArray<{ value: LinearIssueSearchFilter; label: string }> = [
    { value: "all", label: m.editor_references_linear_filter_all() },
    { value: "assigned", label: m.editor_references_linear_filter_assigned() },
    { value: "active", label: m.editor_references_linear_filter_active() },
  ];
  const searchState = useLinearIssueSearch({
    adapter: () => adapter,
    query: () => query,
    filter: () => filter,
  });
  const { query: search, cooldown, retry: retrySearch } = searchState;
  const {
    normalizedQuery,
    validQuery,
    errorTag,
    accountMismatch,
    accountRequired,
    disconnected,
    denied,
    mismatchedQuery,
    waiting,
    issues,
    failure,
    recoveryHref,
    hasRecovery,
    refreshError,
  } = $derived(searchState.current);
  const identity = $derived(`${adapter.scopeKey()}:${filter}:${normalizedQuery}`);
  const actionIds = $derived([
    ...filters.map((item) => `${menuId}-filter-${item.value}`),
    ...issues.map((issue) => `${menuId}-issue-${issue.identifier}`),
    ...(hasRecovery ? [`${menuId}-connect`] : []),
    ...((failure || refreshError) && !cooldown.active && !search.isFetching
      ? [`${menuId}-retry`]
      : []),
  ]);
  const selection = useReferenceSearchSelection({
    editor: () => editor,
    menuId,
    identity: () => identity,
    actionIds: () => actionIds,
    fallbackId: () => actionIds[filters.length] ?? `${menuId}-filter-${filter}`,
    dismiss: () => dismiss(),
    onTab: (event) => cycleFilter(filters, filter, event, selectFilter),
  });
  const selectedId = $derived(selection.selectedId);
  const selectAction = selection.select;

  const selectIssue = (issue: LinearReferenceDetails) => {
    if (editor.isDestroyed || adapter.scopeKey() !== scope || mismatchedQuery || denied) return;
    if (range.to > editor.state.doc.content.size || range.from < 0) return;
    if (linearSearchQuery(editor.state.doc.textBetween(range.from, range.to).slice(1)) !== query)
      return;

    const inserted = editor
      .chain()
      .focus()
      .insertContentAt(range, [makeExternalReferenceNode(issue), { type: "text", text: " " }])
      .run();
    if (!inserted) return;

    recordReferencePick({
      provider: "linear",
      scope,
      term: normalizedQuery,
      externalRef: linearReferenceId(issue),
    });
    adapter.onReferenceInserted?.({
      provider: issue.provider,
      source: "search",
      display: "chip",
      url: issue.url,
    });
    dismiss();
  };

  const selectFilter = (value: LinearIssueSearchFilter) => {
    filter = value;
  };

  const { onKeyDown: handleMenuKey } = selection;

  export const onKeyDown = handleMenuKey;
</script>

<div
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex max-h-[var(--suggestion-available-height,24rem)] w-[min(22rem,calc(100vw-1rem))] min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] flex-col overflow-hidden")}
  data-vaul-no-drag
  role="menu"
  id={menuId}
  aria-label={m.editor_references_linear_results_label()}
>
  <div class="flex shrink-0 items-center gap-1 px-1 py-1.5">
    {#each filters as item (item.value)}
      <button
        type="button"
        tabindex="-1"
        role="menuitemradio"
        id={`${menuId}-filter-${item.value}`}
        {@attach (element) => { if (selectedId === `${menuId}-filter-${item.value}`) element.scrollIntoView?.({ block: "nearest" }); }}
        aria-checked={filter === item.value}
        class={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[0.7rem] font-medium transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring", filter === item.value ? "bg-muted/70 text-primary" : "text-muted-foreground hover:bg-muted/40 hover:text-primary", selectedId === `${menuId}-filter-${item.value}` && "bg-muted/40 text-primary")}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => selectFilter(item.value)}
        onmouseenter={() => selectAction(`${menuId}-filter-${item.value}`)}
      >
        {#if item.value === "all"}
          <span class="flex size-3 items-center justify-center text-muted-foreground [&>svg]:size-3"
            ><LinearIcon /></span
          >
        {/if}
        {item.label}
      </button>
    {/each}
  </div>
  <SuggestionScrollArea class="max-h-72">
    {#if normalizedQuery.length === 1}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">{m.editor_references_linear_search_title()}</p>
        <p class="mt-1 text-xs text-muted-foreground">
          {m.editor_references_linear_search_hint()}
        </p>
      </div>
    {:else if !validQuery}
      <p class="px-2 py-3 text-xs text-muted-foreground" role="status">
        {m.editor_references_linear_query_invalid()}
      </p>
    {:else if waiting}
      <SearchShimmer label={m.editor_references_linear_searching()} />
    {:else if failure}
      <div class="px-4 py-6 text-center" role="status">
        {#if accountRequired}
          <p class="text-sm font-medium">
            {accountMismatch
              ? m.editor_references_linear_connect_matching_account()
              : m.editor_references_linear_connect_your_account()}
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            {#if accountMismatch}
              {m.editor_references_linear_account_mismatch_description()}
            {:else}
              {m.editor_references_linear_account_required_description()}
            {/if}
          </p>
        {:else if cooldown.message}
          <p class="text-sm font-medium">{m.editor_references_linear_rate_limited()}</p>
          <p class="mt-1 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
        {:else}
          <p class="text-sm font-medium">{m.common_feedback_search_unavailable()}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {#if disconnected}
              {#if hasRecovery}
                {m.editor_references_linear_search_disconnected_recoverable()}
              {:else}
                {m.editor_references_linear_search_disconnected_ask_admin()}
              {/if}
            {:else if errorTag === "ExternalReferenceNotFound"}
              {m.editor_references_linear_search_not_found()}
            {:else if errorTag === "ExternalReferenceWorkspaceMismatch"}
              {m.editor_references_linear_search_workspace_mismatch()}
            {:else if errorTag === "ExternalReferenceInvalidTarget"}
              {m.editor_references_linear_search_invalid_target()}
            {:else}
              {m.common_feedback_keep_typing_or_try_again()}
            {/if}
          </p>
        {/if}
        <div class="mt-4 flex items-center justify-center gap-2">
          {#if hasRecovery}
            <a
              href={recoveryHref}
              id={`${menuId}-connect`}
              tabindex="-1"
              role="menuitem"
              target="_blank"
              rel="noopener noreferrer"
              class={cn(buttonVariants({ variant: "secondary", size: "sm" }), "text-xs", selectedId === `${menuId}-connect` && "bg-secondary/80")}
              onmousedown={(event) => event.preventDefault()}
              onmouseenter={() => selectAction(`${menuId}-connect`)}
              >{accountRequired
                ? m.editor_references_linear_connect_account()
                : m.editor_references_linear_connect()}
              <span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span></a
            >
          {/if}
          <button
            type="button"
            role="menuitem"
            id={`${menuId}-retry`}
            tabindex="-1"
            disabled={cooldown.active || search.isFetching}
            class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-xs text-muted-foreground", selectedId === `${menuId}-retry` && "bg-muted/50 text-primary")}
            onpointerdown={(event) => { if (event.pointerType !== "touch") event.preventDefault(); }}
            onmousedown={(event) => event.preventDefault()}
            onclick={retrySearch}
            onmouseenter={() => selectAction(`${menuId}-retry`)}
          >
            {#if accountRequired}
              {m.common_actions_refresh()}
            {:else if denied}
              {m.editor_references_search_check_again()}
            {:else}
              {m.common_actions_try_again()}
            {/if}
          </button>
        </div>
      </div>
    {:else if issues.length === 0}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        {#if filter === "assigned"}
          <p class="break-words text-sm font-medium">
            {normalizedQuery
              ? m.editor_references_linear_assigned_no_matches({ query: normalizedQuery })
              : m.editor_references_linear_assigned_empty()}
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            {m.editor_references_linear_assigned_empty_description()}
          </p>
        {:else if filter === "active" && normalizedQuery.length === 0}
          <p class="text-sm font-medium">{m.editor_references_linear_active_empty()}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {m.editor_references_linear_active_empty_description()}
          </p>
        {:else if normalizedQuery.length === 0}
          <p class="text-sm font-medium">{m.editor_references_linear_empty()}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {m.editor_references_linear_empty_description()}
          </p>
        {:else}
          <p class="break-words text-sm font-medium">
            {m.common_feedback_no_matches_for({ query: normalizedQuery })}
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            {m.editor_references_linear_no_matches_description()}
          </p>
        {/if}
      </div>
    {:else}
      <LinearSearchResults
        {issues}
        query={normalizedQuery}
        {menuId}
        {selectedId}
        {refreshError}
        refreshing={search.isRefetching}
        retryDisabled={cooldown.active || search.isFetching}
        cooldownMessage={cooldown.message}
        onSelect={selectIssue}
        onHover={selectAction}
        onRetry={retrySearch}
      />
    {/if}
  </SuggestionScrollArea>
  <span class="sr-only" role="status"
    >{#if cooldown.message}
      {cooldown.active ? m.editor_references_linear_rate_limited_status() : m.common_feedback_retry_is_available()}
    {:else}
      {search.isFetching ? m.editor_references_linear_searching_status() : m.editor_references_linear_results_loaded({ count: issues.length })}
    {/if}</span
  >
</div>
