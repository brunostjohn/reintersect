<script lang="ts">
  import type { Table } from "@tanstack/table-core";
  import type { TableItem } from "./tableRows";
  import type { TableColumnId } from "./tableSort";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowDownUp from "@lucide/svelte/icons/arrow-down-up";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { sortsDescendingFirst, TABLE_COLUMN_IDS } from "./tableSort";

  interface Props {
    table: Table<TableItem>;
    class?: string;
  }

  const { table, class: className }: Props = $props();

  const current = $derived(table.getState().sorting[0]);
  const label = $derived(
    m.circle_chat_views_table_column({ column: current?.id ?? "lastActivity" }),
  );

  const sortBy = (id: TableColumnId) => {
    const descending = current?.id === id ? !current.desc : sortsDescendingFirst(id);

    table.getColumn(id)?.toggleSorting(descending);
  };
</script>

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        class={cn(
          "size-8 shrink-0 rounded-md text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-9",
          className,
        )}
        aria-label={m.circle_chat_views_table_sort_by({ column: label })}
      >
        <ArrowDownUp class="size-3.5" aria-hidden="true" />
      </Button>
    {/snippet}
  </Dropdown.Trigger>

  <Dropdown.Content align="end" class="w-52">
    {#each TABLE_COLUMN_IDS as id (id)}
      <Dropdown.Item onSelect={() => sortBy(id)}>
        <span class="min-w-0 flex-1 truncate"
          >{m.circle_chat_views_table_column({ column: id })}</span
        >
        {#if current?.id === id}
          {@const Arrow = current.desc ? ArrowDown : ArrowUp}
          <Arrow class="size-3.5 text-muted-foreground" aria-hidden="true" />
        {/if}
      </Dropdown.Item>
    {/each}
  </Dropdown.Content>
</Dropdown.Root>
