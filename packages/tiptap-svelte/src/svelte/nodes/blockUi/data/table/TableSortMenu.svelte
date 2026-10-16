<script module lang="ts">
  import type { SortDirection } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { m } from "@reintersect/copy/messages";

  const SORTED_LABEL = {
    ascending: m.integration_blocks_data_table_sorted_ascending,
    descending: m.integration_blocks_data_table_sorted_descending,
  } as const satisfies {
    readonly [Direction in SortDirection]: (inputs: { column: string }) => string;
  };

  const flipped = (direction: SortDirection): SortDirection =>
    direction === "ascending" ? "descending" : "ascending";
</script>

<script lang="ts">
  import type { TableColumn, TableSort } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import ArrowUpDown from "@lucide/svelte/icons/arrow-up-down";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    columns: ReadonlyArray<TableColumn>;
    sort: TableSort | undefined;
    onSort: (next: TableSort) => void;
  }

  const { columns, sort, onSort }: Props = $props();

  const live = useBlockUiLive();

  const dropdown = new MountWhileOpen(live);

  const active = $derived(
    Option.getOrUndefined(
      Array.findFirst(columns, (column) => sort !== undefined && column.key === sort.key),
    ),
  );
  const triggerLabel = $derived(
    active !== undefined && sort !== undefined
      ? SORTED_LABEL[sort.direction]({ column: active.label })
      : undefined,
  );

  const choose = (key: string) =>
    onSort({ key, direction: sort?.key === key ? flipped(sort.direction) : "ascending" });
</script>

{#snippet direction(className: string)}
  {#if sort?.direction === "descending"}
    <ArrowDown class={className} aria-hidden="true" />
  {:else}
    <ArrowUp class={className} aria-hidden="true" />
  {/if}
{/snippet}

{#snippet trigger(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class={cn(
      "-ms-2 inline-flex h-7 max-w-full items-center gap-1 self-start rounded-md px-2 text-[13px] font-medium leading-[18px] text-foreground/80 transition-colors hover:bg-foreground/[0.06] hover:text-foreground data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground [@media(pointer:coarse)]:h-9",
      BLOCK_UI_FOCUS_RING_CLASS,
    )}
    aria-label={triggerLabel}
    data-table-sort
  >
    {#if active === undefined}
      <ArrowUpDown class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{m.integration_blocks_data_table_sort_menu()}</span>
    {:else}
      {@render direction("size-3.5 shrink-0")}
      <span class="min-w-0 break-words" aria-hidden="true">{active.label}</span>
    {/if}
    <ChevronDown class="size-3.5 shrink-0 text-tone-neutral" aria-hidden="true" />
  </button>
{/snippet}

{#if live.current}
  <Dropdown.Root bind:open={dropdown.open} onOpenChangeComplete={dropdown.settled}>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dropdown.Trigger>
    {#if dropdown.mounted}
      <Dropdown.Content align="start" class="min-w-44 max-w-72">
        <Dropdown.RadioGroup value={sort?.key ?? ""}>
          {#each columns as column (column.key)}
            <Dropdown.RadioItem
              value={column.key}
              onSelect={() => choose(column.key)}
              data-sort-column={column.key}
            >
              {#snippet children({ checked })}
                <BlockUiLabel labelRole="action" text={column.label} class="min-w-0 flex-1" />
                {#if checked}
                  {@render direction("ms-2 size-3.5 shrink-0 text-tone-neutral")}
                {/if}
              {/snippet}
            </Dropdown.RadioItem>
          {/each}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    {/if}
  </Dropdown.Root>
{:else}
  {@render trigger({
    "aria-haspopup": "menu",
    onclick: openWhenLive(live, () => {
      dropdown.open = true;
    }),
  })}
{/if}
