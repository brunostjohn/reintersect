<script lang="ts">
  import type { BoardCardDisplay } from "$lib/components/replica/types";
  import type { PersonId } from "$lib/story/types";
  import ConversationRow from "./ConversationRow.svelte";
  import { compactTableRows, TABLE_COLUMNS, tableRows } from "./conversations";

  interface Props {
    cards: readonly BoardCardDisplay[];
    compact: boolean;
    viewer: PersonId;
  }

  const { cards, compact, viewer }: Props = $props();

  const rows = $derived(compact ? compactTableRows(cards, viewer) : tableRows(cards, viewer));
</script>

<div
  class={compact ? "flex flex-1 flex-col" : "flex h-full min-h-0 flex-col"}
  data-conversations-table=""
>
  {#if !compact}
    <div
      class="shrink-0 overflow-y-hidden border-b border-border/60 px-3 text-xs text-muted-foreground"
      data-conversations-table-header=""
    >
      <div
        class="grid h-9 grid-cols-[minmax(0,1fr)_8rem_8rem_4.5rem_6rem_2rem] items-center gap-x-3 pl-3 pr-1"
      >
        {#each TABLE_COLUMNS as column (column.id)}
          <span
            class={[
              "whitespace-nowrap",
              column.align === "center" && "text-center",
              column.align === "end" && "text-end",
            ]}
          >
            {column.label}
          </span>
        {/each}
        <span></span>
      </div>
    </div>
  {/if}

  <div class={compact ? "flex-1" : "min-h-0 flex-1 overflow-hidden"} data-conversations-scroll="">
    <ul class="relative">
      {#each rows as row (row.card.conversation)}
        <li>
          <ConversationRow card={row.card} {compact} {viewer} />
        </li>
      {/each}
    </ul>
  </div>
</div>
