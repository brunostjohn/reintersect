<script lang="ts">
  import type { LinearReferenceDetails } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import LinearStatusIcon from "#svelte/nodes/externalReference/LinearStatusIcon.svelte";
  import { highlightSubsequence } from "#svelte/nodes/mention/suggestionState.svelte.ts";

  interface Props {
    issues: readonly LinearReferenceDetails[];
    query: string;
    menuId: string;
    selectedId: string;
    refreshError: boolean;
    refreshing: boolean;
    retryDisabled: boolean;
    cooldownMessage?: string;
    onSelect: (issue: LinearReferenceDetails) => void;
    onHover: (id: string) => void;
    onRetry: () => void;
  }

  const {
    issues,
    query,
    menuId,
    selectedId,
    refreshError,
    refreshing,
    retryDisabled,
    cooldownMessage,
    onSelect,
    onHover,
    onRetry,
  }: Props = $props();
</script>

<div class="p-0.5 pt-1">
  {#each issues as issue (issue.identifier)}
    {@const id = `${menuId}-issue-${issue.identifier}`}
    <button
      type="button"
      role="menuitem"
      {id}
      tabindex="-1"
      {@attach (element) => { if (id === selectedId) element.scrollIntoView?.({ block: "nearest" }); }}
      class={cn("group flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring", id === selectedId && "bg-muted/50")}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onSelect(issue)}
      onpointermove={(event) => { if (event.pointerType === "mouse") onHover(id); }}
    >
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-medium leading-tight">
          {#each highlightSubsequence(issue.title, query) as part, index (index)}
            <span class:text-foreground={part.matched} class:font-bold={part.matched}
              >{part.character}</span
            >
          {/each}
        </span>
        <span
          class="mt-[3px] flex items-center gap-1.5 text-xs leading-tight text-muted-foreground"
        >
          {#if issue.status}
            <span class="flex size-3 shrink-0 items-center justify-center [&>svg]:size-3"
              ><LinearStatusIcon type={issue.statusType} color={issue.statusColor} /></span
            >
          {/if}
          <span class="truncate"
            >{[issue.status, issue.identifier, issue.assignee].filter(Boolean).join(" · ")}</span
          >
        </span>
      </span>
    </button>
  {/each}
  {#if cooldownMessage}
    <p class="px-2 pt-2 text-xs text-muted-foreground">
      {m.editor_references_linear_rate_limited_with_results()}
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
      onpointermove={(event) => { if (event.pointerType === "mouse") onHover(`${menuId}-retry`); }}
      onclick={onRetry}
    >
      {m.editor_references_search_refresh_results()}
    </button>
  {:else if refreshing}
    <p class="px-2 py-2 text-xs text-muted-foreground">{m.editor_references_search_refreshing()}</p>
  {/if}
</div>
