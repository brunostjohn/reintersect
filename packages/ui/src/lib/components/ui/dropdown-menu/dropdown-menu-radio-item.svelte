<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import { DropdownMenu as DropdownMenuPrimitive, type WithoutChild } from "bits-ui";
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
    "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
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
