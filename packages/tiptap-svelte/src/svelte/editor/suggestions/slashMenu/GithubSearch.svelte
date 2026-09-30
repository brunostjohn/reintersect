<script lang="ts">
  import type { GithubSearchFilter } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import type { GithubSearchRow } from "./githubSearchRows";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { makeExternalReferenceNode } from "@reintersect/tiptap/isomorphic";
  import { buttonVariants, COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import { githubReferenceProvider } from "#svelte/nodes/externalReference/providers/github.ts";
  import GithubSearchResults from "./GithubSearchResults.svelte";
  import { githubReferenceId, recordReferencePick } from "./referenceFrecency";
  import SearchShimmer from "./SearchShimmer.svelte";
  import { githubSearchQuery } from "./searchQueries";
  import { useGithubSearch } from "./useGithubSearch.svelte.ts";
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
  }

  const { editor, range, adapter, query, dismiss }: Props = $props();

  const scope = untrack(() => adapter.scopeKey("github"));
  const menuId = $props.id();
  const filters: ReadonlyArray<{ value: GithubSearchFilter; label: string }> = [
    { value: "all", label: m.common_labels_all() },
    { value: "repositories", label: m.common_labels_repositories() },
    { value: "issues", label: m.editor_references_github_filter_issues() },
    { value: "pull_requests", label: m.editor_references_github_filter_pull_requests() },
    { value: "code", label: m.common_labels_code() },
  ];
  const searchState = useGithubSearch({ adapter: () => adapter, query: () => query });
  const { query: search, cooldown, retry: retrySearch, selectFilter } = searchState;
  const {
    term,
    filter,
    validQuery,
    errorTag,
    disconnected,
    denied,
    mismatchedQuery,
    rows,
    failure,
    recoveryHref,
    hasRecovery,
    refreshError,
    codeUnavailable,
    truncated,
    waiting,
  } = $derived(searchState.current);
  const accountHref = $derived(adapter.accountSettingsHref("github"));
  const connectable = $derived(
    codeUnavailable !== null &&
      accountHref !== undefined &&
      (filter === "all" || filter === "code"),
  );
  const identity = $derived(`${adapter.scopeKey("github")}:${filter}:${term}`);
  const actionIds = $derived([
    ...rows.map((row) => `${menuId}-${row.id}`),
    ...(connectable ? [`${menuId}-connect`] : []),
    ...(hasRecovery ? [`${menuId}-recover`] : []),
    ...((failure || refreshError) && !cooldown.active && !search.isFetching
      ? [`${menuId}-retry`]
      : []),
  ]);
  const selection = useReferenceSearchSelection({
    editor: () => editor,
    menuId,
    identity: () => identity,
    actionIds: () => actionIds,
    fallbackId: () => actionIds[0] ?? `${menuId}-filter-${filter}`,
    dismiss: () => dismiss(),
    onTab: (event) => cycleFilter(filters, filter, event, selectFilter),
  });
  const selectedId = $derived(selection.selectedId);
  const selectAction = selection.select;

  const selectRow = (row: GithubSearchRow) => {
    if (editor.isDestroyed || adapter.scopeKey("github") !== scope || mismatchedQuery || denied)
      return;
    if (range.to > editor.state.doc.content.size || range.from < 0) return;
    if (githubSearchQuery(editor.state.doc.textBetween(range.from, range.to).slice(1)) !== query)
      return;

    const attrs = {
      provider: "github" as const,
      identifier: row.target.identifier,
      url: row.target.url,
      title: row.title,
    };
    const inserted = editor
      .chain()
      .focus()
      .insertContentAt(range, [makeExternalReferenceNode(attrs), { type: "text", text: " " }])
      .run();
    if (!inserted) return;

    recordReferencePick({
      provider: "github",
      scope,
      term,
      externalRef: githubReferenceId(row),
    });
    adapter.onReferenceInserted?.({
      provider: "github",
      source: "search",
      display: "chip",
      url: attrs.url,
    });
    dismiss();
  };

  const { onKeyDown: handleMenuKey } = selection;

  export const onKeyDown = handleMenuKey;
</script>

<div
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex max-h-[var(--suggestion-available-height,24rem)] w-[min(24rem,calc(100vw-1rem))] min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] flex-col overflow-hidden")}
  data-vaul-no-drag
  role="menu"
  id={menuId}
  aria-label={m.editor_references_github_results_label()}
>
  <div
    class="flex shrink-0 items-center gap-1 overflow-x-auto px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
  >
    {#each filters as item (item.value)}
      <button
        type="button"
        tabindex="-1"
        role="menuitemradio"
        id={`${menuId}-filter-${item.value}`}
        aria-checked={filter === item.value}
        class={cn("shrink-0 rounded-md px-2 py-1 text-[0.7rem] font-medium transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring", filter === item.value ? "bg-muted/70 text-primary" : "text-muted-foreground hover:bg-muted/40 hover:text-primary")}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => selectFilter(item.value)}
      >
        {item.label}
      </button>
    {/each}
  </div>
  <SuggestionScrollArea class="max-h-72">
    {#if !validQuery}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">{m.editor_references_github_search_title()}</p>
        <p class="mt-1 text-xs text-muted-foreground">
          {m.editor_references_github_search_hint()}
        </p>
      </div>
    {:else if waiting}
      <SearchShimmer label={m.editor_references_github_searching()} />
    {:else if failure}
      <div class="px-4 py-6 text-center" role="status">
        {#if cooldown.message}
          <p class="text-sm font-medium">{githubReferenceProvider.settingsCopy.rateLimited}</p>
          <p class="mt-1 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
        {:else}
          <p class="text-sm font-medium">{m.common_feedback_search_unavailable()}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {#if disconnected}
              {#if hasRecovery}
                {m.editor_references_github_search_disconnected_recoverable()}
              {:else}
                {m.editor_references_github_search_disconnected_ask_admin()}
              {/if}
            {:else if errorTag === "ExternalReferenceWorkspaceMismatch"}
              {m.editor_references_github_search_workspace_mismatch()}
            {:else}
              {m.common_feedback_keep_typing_or_try_again()}
            {/if}
          </p>
        {/if}
        <div class="mt-4 flex items-center justify-center gap-2">
          {#if hasRecovery}
            <a
              href={recoveryHref}
              id={`${menuId}-recover`}
              tabindex="-1"
              role="menuitem"
              target="_blank"
              rel="noopener noreferrer"
              class={cn(buttonVariants({ variant: "secondary", size: "sm" }), "text-xs", selectedId === `${menuId}-recover` && "bg-secondary/80")}
              onmousedown={(event) => event.preventDefault()}
              onmouseenter={() => selectAction(`${menuId}-recover`)}
              ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.common_actions_connect_github()}<span
                class="sr-only"
              >
                {m.common_a11y_opens_in_new_tab()}</span
              ></a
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
            {denied ? m.editor_references_search_check_again() : m.common_actions_try_again()}
          </button>
        </div>
      </div>
    {:else if rows.length === 0}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">
          {codeUnavailable && filter === "code" ? m.editor_references_github_code_needs_account() : m.editor_references_github_no_results()}
        </p>
        {#if connectable}
          <a
            href={accountHref}
            id={`${menuId}-connect`}
            tabindex="-1"
            role="menuitem"
            target="_blank"
            rel="noopener noreferrer"
            class={cn("mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-xs text-muted-foreground underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring", selectedId === `${menuId}-connect` && "bg-muted/50")}
            onmousedown={(event) => event.preventDefault()}
            onmouseenter={() => selectAction(`${menuId}-connect`)}
            ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.editor_references_github_connect_account_for_code()}<span
              class="sr-only"
            >
              {m.common_a11y_opens_in_new_tab()}</span
            ></a
          >
        {/if}
      </div>
    {:else}
      <GithubSearchResults
        {rows}
        {term}
        {menuId}
        {selectedId}
        {truncated}
        {codeUnavailable}
        accountHref={connectable ? accountHref : undefined}
        {refreshError}
        refreshing={search.isRefetching}
        retryDisabled={cooldown.active || search.isFetching}
        cooldownMessage={cooldown.message}
        onSelect={selectRow}
        onHover={selectAction}
        onRetry={retrySearch}
      />
    {/if}
  </SuggestionScrollArea>
  <span class="sr-only" role="status"
    >{#if cooldown.message}
      {cooldown.active ? m.editor_references_github_rate_limited_status() : m.common_feedback_retry_is_available()}
    {:else}
      {search.isFetching ? m.editor_references_github_searching_status() : m.editor_references_github_results_loaded({ count: rows.length })}
    {/if}</span
  >
</div>
