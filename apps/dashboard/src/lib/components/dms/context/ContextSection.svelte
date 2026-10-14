<script lang="ts" generics="T">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";

  interface Props {
    name: string;
    label: string;
    items: ReadonlyArray<T>;
    key: (item: T) => string;
    row: Snippet<[T]>;
    limit?: number;
    counted?: boolean;
    count?: number;
    note?: string;
  }

  const { name, label, items, key, row, limit, counted = true, count, note }: Props = $props();

  const headingId = $props.id();
  const listId = `${headingId}-list`;

  let expanded = $state(false);

  const overflow = $derived(limit === undefined ? 0 : Math.max(0, items.length - limit));
  const shown = $derived(limit === undefined || expanded ? items : Array.take(items, limit));
  const shownCount = $derived(count ?? items.length);
</script>

{#if items.length > 0}
  <section aria-labelledby={headingId} class="flex flex-col gap-1" data-dm-context-section={name}>
    <div class="flex h-6 items-center gap-2">
      <h3 id={headingId} class="text-xs font-semibold uppercase text-muted-foreground">{label}</h3>
      {#if counted && shownCount > 0}
        <span class="text-xs tabular-nums text-muted-foreground" data-dm-context-count="">
          {shownCount}
        </span>
      {/if}
    </div>

    <ul id={listId} class="flex flex-col">
      {#each shown as item (key(item))}
        <li>{@render row(item)}</li>
      {/each}
    </ul>

    {#if overflow > 0}
      <button
        type="button"
        class="-ml-2 flex h-8 w-fit items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={expanded}
        aria-controls={listId}
        data-dm-context-more={name}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? m.dm_context_show_less() : m.dm_context_show_more({ count: overflow })}
      </button>
    {/if}

    {#if note}
      <p class="pt-1 text-xs leading-4 text-muted-foreground">{note}</p>
    {/if}
  </section>
{/if}
