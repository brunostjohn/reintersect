<script lang="ts">
  import {
    ContextMenu as ContextMenuPrimitive,
    DropdownMenu as DropdownMenuPrimitive,
    type WithoutChild,
  } from "bits-ui";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  const contextOrDropdown = whichOne();

  let {
    ref = $bindable(null),
    class: className,
    children: childrenProp,
    ...restProps
  }: WithoutChild<DropdownMenuPrimitive.RadioItemProps> = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenuPrimitive.RadioItem
    bind:ref
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {...restProps}
  >
    {#snippet children({ checked })}
      {@render childrenProp?.({ checked })}
    {/snippet}
  </ContextMenuPrimitive.RadioItem>
{:else}
  <DropdownMenuPrimitive.RadioItem
    bind:ref
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {...restProps}
  >
    {#snippet children({ checked })}
      {@render childrenProp?.({ checked })}
    {/snippet}
  </DropdownMenuPrimitive.RadioItem>
{/if}
