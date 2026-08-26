<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { ContextMenu as ContextMenuPrimitive, type WithoutChild } from "bits-ui";
  import { COMPACT_MENU_SUB_TRIGGER_CLASS } from "#lib/components/ui/menuAppearance.js";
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
    COMPACT_MENU_SUB_TRIGGER_CLASS,
    inset && "pl-8",
    className
  )}
  {...restProps}
>
  {@render children?.()}
  <span class="ml-auto flex shrink-0 pl-4">
    <ChevronRight />
  </span>
</ContextMenuPrimitive.SubTrigger>
