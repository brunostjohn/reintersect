<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { cn } from "$lib/utils.js";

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
    "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50 max-md:min-h-10 max-md:px-3 max-md:py-2.5 max-md:text-base max-md:[&_svg]:size-5",
    inset && "pl-8",
    className
  )}
  {...restProps}
/>
