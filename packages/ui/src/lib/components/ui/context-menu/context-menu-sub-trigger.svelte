<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { ContextMenu as ContextMenuPrimitive, type WithoutChild } from "bits-ui";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    inset,
    children,
    ...restProps
  }: WithoutChild<ContextMenuPrimitive.SubTriggerProps> & {
    inset?: boolean;
  } = $props();
</script>

<ContextMenuPrimitive.SubTrigger
  bind:ref
  class={cn(
    "flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[state=open]:bg-accent data-[highlighted]:text-accent-foreground data-[state=open]:text-accent-foreground max-md:min-h-10 max-md:px-3 max-md:py-2.5 max-md:text-base max-md:[&_svg]:size-5",
    inset && "pl-8",
    className
  )}
  {...restProps}
>
  {@render children?.()}
  <ChevronRight class="ml-auto size-4" />
</ContextMenuPrimitive.SubTrigger>
