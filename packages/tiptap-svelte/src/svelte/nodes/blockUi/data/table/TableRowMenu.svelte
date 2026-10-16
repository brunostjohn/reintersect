<script lang="ts">
  import type { MenuItemAttr } from "@reintersect/tiptap/isomorphic/blockUi";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import ControlGlyph from "#svelte/nodes/blockUi/interactive/icon/ControlGlyph.svelte";
  import { BLOCK_UI_INSET_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { useTableRowMenus } from "./rowMenus.svelte.ts";

  interface Props {
    rowKey: string;
    items: ReadonlyArray<MenuItemAttr>;
    name: string;
  }

  const { rowKey, items, name }: Props = $props();

  const menus = useTableRowMenus();
  const live = useBlockUiLive();

  const label = $derived(m.integration_blocks_data_table_row_actions({ row: name }));
  const open = $derived(menus?.isOpenFor(rowKey) === true);
  const busy = $derived(menus?.isBusy(rowKey) === true);
  const copy = $derived(menus?.copyStatusFor(rowKey) ?? "idle");
  const signalled = $derived(busy || copy === "completed" || copy === "failed");
</script>

<button
  type="button"
  class={cn(
    "inline-flex size-7 items-center justify-center rounded-md text-tone-neutral transition-colors hover:bg-foreground/[0.06] hover:text-foreground data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground [@media(pointer:coarse)]:size-9 [&_svg]:size-4",
    BLOCK_UI_INSET_FOCUS_RING_CLASS,
  )}
  aria-label={label}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-busy={busy ? "true" : undefined}
  data-state={open ? "open" : "closed"}
  data-row-menu={rowKey}
  onpointerdown={() => menus?.press(rowKey)}
  onclick={(event) => {
    const target = { key: rowKey, name, items, anchor: event.currentTarget };

    if (live.current) menus?.toggle(target);
    else openWhenLive(live, () => menus?.toggle(target))();
  }}
>
  {#if signalled}
    <ControlGlyph {busy} {copy} />
  {:else}
    <Ellipsis aria-hidden="true" />
  {/if}
</button>
