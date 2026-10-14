<script lang="ts">
  import type { GithubCodeSearchUnavailable } from "@reintersect/effect/schema";
  import type { GithubSearchRow } from "./githubSearchRows";
  import { m } from "@reintersect/copy/messages";
  import { withoutTypographicDashes } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui";
  import GithubStatusIcon from "#svelte/nodes/externalReference/GithubStatusIcon.svelte";
  import { highlightSubsequence } from "#svelte/nodes/mention/suggestionState.svelte.ts";

  interface Props {
    rows: readonly GithubSearchRow[];
    term: string;
    menuId: string;
    selectedId: string;
    truncated: boolean;
    codeUnavailable: GithubCodeSearchUnavailable | null;
    accountHref: string | undefined;
    refreshError: boolean;
    refreshing: boolean;
    retryDisabled: boolean;
    cooldownMessage?: string;
    onSelect: (row: GithubSearchRow) => void;
    onHover: (id: string) => void;
    onRetry: () => void;
  }

  const {
    rows,
    term,
    menuId,
    selectedId,
    truncated,
    codeUnavailable,
    accountHref,
    refreshError,
    refreshing,
    retryDisabled,
    cooldownMessage,
    onSelect,
    onHover,
    onRetry,
  }: Props = $props();

  const trailing = (row: GithubSearchRow) => {
    const repository = withoutTypographicDashes(row.repository);

    return "number" in row.target ? `${repository} #${row.target.number}` : repository;
  };

  const label = (row: GithubSearchRow) => {
    const directory = withoutTypographicDashes(row.directory ?? "");

    return [
      ...(directory ? [{ text: directory, matched: false, muted: true }] : []),
      ...highlightSubsequence(withoutTypographicDashes(row.title), term).map((run) => ({
        ...run,
        muted: false,
      })),
    ];
  };
</script>

<div class="p-0.5 pt-1">
  {#each rows as row (row.id)}
    {@const id = `${menuId}-${row.id}`}
    <button
      type="button"
      role="menuitem"
      {id}
      tabindex="-1"
      {@attach (element) => { if (id === selectedId) element.scrollIntoView?.({ block: "nearest" }); }}
      class={cn("group flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring", id === selectedId && "bg-muted/50")}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onSelect(row)}
      onmouseenter={() => onHover(id)}
    >
      <GithubStatusIcon kind={row.kind} state={row.state} />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-medium leading-tight">
          {#each label(row) as run, index (index)}
            <span
              class:text-foreground={run.matched}
              class:font-bold={run.matched}
              class:font-normal={run.muted}
              class:text-muted-foreground={run.muted}
              >{run.text}</span
            >
          {/each}
        </span>
        <span class="mt-[3px] block truncate text-xs leading-tight text-muted-foreground"
          >{trailing(row)}</span
        >
      </span>
    </button>
  {/each}
  {#if truncated}
    <p class="px-2 pb-1 pt-2 text-xs text-muted-foreground">
      {m.editor_references_github_truncated()}
    </p>
  {/if}
  {#if codeUnavailable && accountHref}
    <a
      id={`${menuId}-connect`}
      href={accountHref}
      role="menuitem"
      tabindex="-1"
      target="_blank"
      rel="noopener noreferrer"
      class={cn("flex min-h-11 items-center rounded-lg px-2 text-xs text-muted-foreground no-underline transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring", selectedId === `${menuId}-connect` && "bg-muted/50")}
      onmousedown={(event) => event.preventDefault()}
      onmouseenter={() => onHover(`${menuId}-connect`)}
      ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.editor_references_github_connect_account_for_code()}<span
        class="sr-only"
      >
        {m.common_a11y_opens_in_new_tab()}</span
      ></a
    >
  {/if}
  {#if cooldownMessage}
    <p class="px-2 pt-2 text-xs text-muted-foreground">
      {m.editor_references_github_rate_limited_with_results()}
    </p>
    <p class="px-2 text-xs text-muted-foreground" aria-live="off">{cooldownMessage}</p>
  {/if}
  {#if refreshError}
    {#if !cooldownMessage}
      <p class="px-2 pt-2 text-xs text-muted-foreground">
        {m.editor_references_search_refresh_failed()}
      </p>
    {/if}
    <button
      type="button"
      role="menuitem"
      id={`${menuId}-retry`}
      tabindex="-1"
      disabled={retryDisabled}
      class={cn("min-h-11 w-full rounded-md px-2 text-left text-xs underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60", selectedId === `${menuId}-retry` && "bg-muted/50")}
      onmousedown={(event) => event.preventDefault()}
      onmouseenter={() => onHover(`${menuId}-retry`)}
      onclick={onRetry}
    >
      {m.editor_references_search_refresh_results()}
    </button>
  {:else if refreshing}
    <p class="px-2 py-2 text-xs text-muted-foreground">{m.editor_references_search_refreshing()}</p>
  {/if}
</div>
