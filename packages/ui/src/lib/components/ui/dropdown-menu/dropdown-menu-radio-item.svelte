<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import { DropdownMenu as DropdownMenuPrimitive, type WithoutChild } from "bits-ui";
  import { COMPACT_MENU_INDICATOR_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    children: childrenProp,
    ...restProps
  }: WithoutChild<DropdownMenuPrimitive.RadioItemProps> = $props();
</script>

<DropdownMenuPrimitive.RadioItem
  bind:ref
  class={cn(
    COMPACT_MENU_INDICATOR_ITEM_CLASS,
    className
  )}
  {...restProps}
>
  {#snippet children({ checked })}
    {@render childrenProp?.({ checked })}
    <!-- Trailing check, matching Dropdown.Item's padding and gap rather than reserving an
         indicator gutter. Kept mounted but transparent when unselected so selecting an
         option doesn't reflow the row. -->
    <Check class={cn("ml-auto", !checked && "text-transparent")} />
  {/snippet}
</DropdownMenuPrimitive.RadioItem>
