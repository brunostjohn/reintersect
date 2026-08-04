<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    inset,
    ...restProps
  }: ContextMenuPrimitive.ItemProps & {
    inset?: boolean;
  } = $props();
</script>

<ContextMenuPrimitive.Item
  bind:ref
  class={cn(
    COMPACT_MENU_ITEM_CLASS,
    inset && "pl-8",
    className
  )}
  {...restProps}
/>
