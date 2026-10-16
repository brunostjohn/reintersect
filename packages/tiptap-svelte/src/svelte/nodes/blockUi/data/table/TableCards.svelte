<script lang="ts">
  import type { StackedTableRow } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cellText } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import BlockUiListGrid from "#svelte/nodes/blockUi/primitives/BlockUiListGrid.svelte";
  import BlockUiListRow from "#svelte/nodes/blockUi/primitives/BlockUiListRow.svelte";
  import BlockUiTitleLink from "#svelte/nodes/blockUi/primitives/BlockUiTitleLink.svelte";
  import { TILE_SURFACE_CLASS } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { rowLinkTarget } from "./rowLink.ts";
  import TableCell from "./TableCell.svelte";
  import TableRowMenu from "./TableRowMenu.svelte";

  interface Props {
    cards: ReadonlyArray<StackedTableRow>;
    menus: boolean;
    labelledBy: string;
  }

  const { cards, menus, labelledBy }: Props = $props();

  const uid = $props.id();
</script>

<ul class="m-0 flex min-w-0 list-none flex-col gap-2 p-0" aria-labelledby={labelledBy}>
  {#each cards as card (card.key)}
    {@const titleId = `${uid}-${card.key}`}
    {@const name = cellText(card.title)}
    {@const link = rowLinkTarget({
      href: card.href,
      cells: [
        { key: card.titleColumn.key, view: card.title },
        ...Array.map(card.fields, ({ column, view }) => ({ key: column.key, view })),
      ],
    })}
    <li
      class={cn(
        "m-0 flex min-w-0 flex-col gap-2 rounded-lg px-3 py-2.5",
        TILE_SURFACE_CLASS,
        card.href !== undefined && "transition-colors hover:bg-foreground/[0.06]",
      )}
      data-table-card
    >
      <div class="flex min-w-0 items-start gap-2">
        <div id={titleId} class={cn(BLOCK_UI_TYPE.label, "min-w-0 flex-1 text-foreground")}>
          {#if card.href !== undefined && link.kind === "cell" && link.key === card.titleColumn.key}
            <BlockUiTitleLink href={card.href} text={name}>
              <TableCell view={card.title} column={card.titleColumn} textRole="title" />
            </BlockUiTitleLink>
          {:else}
            <TableCell view={card.title} column={card.titleColumn} textRole="title" />
          {/if}
        </div>
        {#if card.href !== undefined && link.kind === "icon"}
          <div class="-my-0.5 shrink-0">
            <BlockUiTitleLink href={card.href} />
          </div>
        {/if}
        {#if menus && card.menu !== undefined && card.menu.length > 0}
          <div class="-my-1 -me-1.5 shrink-0" data-card-menu>
            <TableRowMenu rowKey={card.key} items={card.menu} {name} />
          </div>
        {/if}
      </div>
      {#if card.fields.length > 0}
        <BlockUiListGrid kind="facts" density="compact">
          {#each card.fields as field (field.column.key)}
            {#snippet label()}
              <BlockUiLabel
                labelRole="column"
                text={field.column.label}
                class={BLOCK_UI_TYPE.meta}
              />
            {/snippet}
            {#snippet value()}
              <div class={cn(BLOCK_UI_TYPE.body, "min-w-0 text-foreground")}>
                {#if card.href !== undefined && link.kind === "cell" && link.key === field.column.key}
                  <BlockUiTitleLink href={card.href} text={cellText(field.view)}>
                    <TableCell view={field.view} column={field.column} textRole="title" />
                  </BlockUiTitleLink>
                {:else}
                  <TableCell view={field.view} column={field.column} />
                {/if}
              </div>
            {/snippet}
            <BlockUiListRow
              title={label}
              description={value}
              titleId="{titleId}-{field.column.key}"
              dataType="uiTableField"
            />
          {/each}
        </BlockUiListGrid>
      {/if}
    </li>
  {/each}
</ul>
