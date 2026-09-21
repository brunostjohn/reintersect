<script lang="ts">
  import type {
    ExternalReferenceDetails,
    LinearIssueSearchFilter,
  } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { makeExternalReferenceNode } from "@reintersect/tiptap/isomorphic";
  import {
    buttonVariants,
    COMPACT_MENU_CONTENT_CLASS,
    cn,
    syncShimmerPhase,
  } from "@reintersect/ui";
  import { untrack } from "svelte";
  import LinearIcon from "#svelte/nodes/externalReference/LinearIcon.svelte";
  import LinearSearchResults from "./LinearSearchResults.svelte";
  import { linearSearchQuery } from "./linear";
  import { useLinearIssueSearch } from "./useLinearIssueSearch.svelte.ts";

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
    { value: "all", label: "All issues" },
    { value: "assigned", label: "Assigned to me" },
    { value: "active", label: "Recently active" },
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
  let active = $state({ identity: "", id: "" });
  const selectedId = $derived(
    active.identity === identity && actionIds.includes(active.id)
      ? active.id
      : (actionIds[filters.length] ?? `${menuId}-filter-${filter}`),
  );

  const selectAction = (id: string) => {
    active = { identity, id };
  };

  $effect(() => {
    const input = editor.view.dom;
    const previousControls = input.getAttribute("aria-controls");
    const previousActive = input.getAttribute("aria-activedescendant");
    input.setAttribute("aria-controls", menuId);
    input.setAttribute("aria-activedescendant", selectedId);

    return () => {
      if (previousControls) input.setAttribute("aria-controls", previousControls);
      else input.removeAttribute("aria-controls");
      if (previousActive) input.setAttribute("aria-activedescendant", previousActive);
      else input.removeAttribute("aria-activedescendant");
    };
  });

  const selectIssue = (issue: ExternalReferenceDetails) => {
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

    adapter.onReferenceInserted?.({ provider: issue.provider, source: "search" });
    dismiss();
  };

  const selectFilter = (value: LinearIssueSearchFilter) => {
    filter = value;
  };

  export const onKeyDown = ({ event }: Pick<SuggestionKeyDownProps, "event">) => {
    if (event.isComposing) return false;
    switch (event.key) {
      case "Tab": {
        const direction = event.shiftKey ? -1 : 1;
        const index = filters.findIndex((item) => item.value === filter);
        const next = filters[(index + direction + filters.length) % filters.length];
        if (next) selectFilter(next.value);
        return true;
      }
      case "Escape":
        dismiss();
        return true;
      case "ArrowDown":
      case "ArrowUp": {
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const index = actionIds.indexOf(selectedId);
        const next = actionIds[(index + direction + actionIds.length) % actionIds.length];
        if (next) selectAction(next);
        return true;
      }
      case "Home":
      case "End": {
        const next = event.key === "Home" ? actionIds[0] : actionIds.at(-1);
        if (next) selectAction(next);
        return true;
      }
      case "Enter":
        document.getElementById(selectedId)?.click();
        return true;
      default:
        return false;
    }
  };
</script>

<div
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group w-[min(22rem,calc(100vw-1rem))]")}
  role="menu"
  id={menuId}
  aria-label="Linear issues"
>
  <div class="flex items-center gap-1 px-1 py-1.5">
    {#each filters as item (item.value)}
      <button
        type="button"
        tabindex="-1"
        role="menuitemradio"
        id={`${menuId}-filter-${item.value}`}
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
  {#if normalizedQuery.length === 1}
    <div class="px-4 py-7 text-center" role="status">
      <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-medium">Search Linear issues</p>
      <p class="mt-1 text-xs text-muted-foreground">
        Keep typing an issue ID or title after /linear.
      </p>
    </div>
  {:else if !validQuery}
    <p class="px-2 py-3 text-xs text-muted-foreground" role="status">
      Search with up to 200 characters, or paste a full Linear issue URL.
    </p>
  {:else if waiting}
    <div class="space-y-1 p-1.5" role="status" {@attach syncShimmerPhase}>
      <span class="sr-only">Searching Linear…</span>
      {#each [0, 1, 2] as index (index)}
        <div
          class="flex min-h-12 flex-col justify-center gap-2 rounded-lg px-2 py-2"
          aria-hidden="true"
        >
          <span class="shimmer-block h-3.5 w-5/6 rounded bg-muted"></span>
          <span class="shimmer-block h-3 w-1/2 rounded bg-muted"></span>
        </div>
      {/each}
    </div>
  {:else if failure}
    <div class="px-4 py-6 text-center" role="status">
      {#if accountRequired}
        <p class="text-sm font-medium">
          {accountMismatch ? "Connect the matching Linear account" : "Connect your Linear account"}
        </p>
        <p class="mt-1 text-xs text-muted-foreground">
          {#if accountMismatch}
            Your Linear account doesn’t match this workspace. Connect an account from the same
            Linear workspace to see your assigned issues.
          {:else}
            Connect your personal Linear account to see issues assigned to you.
          {/if}
        </p>
      {:else if cooldown.message}
        <p class="text-sm font-medium">Linear request limit reached</p>
        <p class="mt-1 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
      {:else}
        <p class="text-sm font-medium">Search is unavailable</p>
        <p class="mt-1 text-xs text-muted-foreground">
          {#if disconnected}
            {#if hasRecovery}
              Connect or reconnect Linear in workspace settings to search issues.
            {:else}
              Ask a workspace admin to connect or reconnect Linear.
            {/if}
          {:else if errorTag === "ExternalReferenceNotFound"}
            This workspace’s Linear connection couldn’t find or access that issue. Check the issue
            ID or link, and confirm the connection has access.
          {:else if errorTag === "ExternalReferenceWorkspaceMismatch"}
            This link belongs to a different Linear workspace. Use an issue from this workspace’s
            connected Linear workspace.
          {:else if errorTag === "ExternalReferenceInvalidTarget"}
            Enter a valid Linear issue URL or issue ID, such as REI-123.
          {:else}
            Keep typing or try again in a moment.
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
            >{accountRequired ? "Connect account" : "Connect Linear"}
            <span class="sr-only"> (opens in a new tab)</span></a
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
            Refresh
          {:else if denied}
            Check again
          {:else}
            Try again
          {/if}
        </button>
      </div>
    </div>
  {:else if issues.length === 0}
    <div class="px-4 py-7 text-center" role="status">
      <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
      {#if filter === "assigned"}
        <p class="break-words text-sm font-medium">
          {normalizedQuery ? `No assigned issues match “${normalizedQuery}”` : "No assigned issues found"}
        </p>
        <p class="mt-1 text-xs text-muted-foreground">
          No matching issues assigned to your linked Linear account are available through this
          workspace’s connection.
        </p>
      {:else if filter === "active" && normalizedQuery.length === 0}
        <p class="text-sm font-medium">No recently active issues found</p>
        <p class="mt-1 text-xs text-muted-foreground">
          No recently active issues are available through this workspace’s Linear connection.
        </p>
      {:else if normalizedQuery.length === 0}
        <p class="text-sm font-medium">No issues yet</p>
        <p class="mt-1 text-xs text-muted-foreground">
          Type to search Linear by title or identifier.
        </p>
      {:else}
        <p class="break-words text-sm font-medium">No matches for “{normalizedQuery}”</p>
        <p class="mt-1 text-xs text-muted-foreground">Try an issue title or full identifier.</p>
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
  <span class="sr-only" role="status"
    >{#if cooldown.message}
      {cooldown.active ? "Linear request limit reached. Retry is temporarily unavailable." : "Retry is available."}
    {:else}
      {search.isFetching ? "Searching Linear" : `${issues.length} issues loaded`}
    {/if}</span
  >
</div>
