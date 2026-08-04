<script lang="ts">
  import Circle from "@lucide/svelte/icons/circle";
  import { ContextMenu as ContextMenuPrimitive, type WithoutChild } from "bits-ui";
  import { COMPACT_MENU_INDICATOR_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    children: childrenProp,
    ...restProps
  }: WithoutChild<ContextMenuPrimitive.RadioItemProps> = $props();
</script>

<ContextMenuPrimitive.RadioItem
  bind:ref
  class={cn(
    COMPACT_MENU_INDICATOR_ITEM_CLASS,
    className
  )}
  {...restProps}
>
  {#snippet children({ checked })}
    <span class="absolute left-2 flex size-3.5 items-center justify-center">
      {#if checked}
        <Circle class="size-2 fill-current" />
      {/if}
    </span>
    {@render childrenProp?.({ checked })}
  {/snippet}
</ContextMenuPrimitive.RadioItem>
