<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { COMPACT_MENU_SEPARATOR_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: ContextMenuPrimitive.SeparatorProps = $props();
</script>

<ContextMenuPrimitive.Separator
  bind:ref
  class={cn(COMPACT_MENU_SEPARATOR_CLASS, className)}
  {...restProps}
/>
