<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { COMPACT_MENU_GROUP_HEADING_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    inset,
    ...restProps
  }: ContextMenuPrimitive.GroupHeadingProps & {
    inset?: boolean;
  } = $props();
</script>

<ContextMenuPrimitive.GroupHeading
  bind:ref
  class={cn(COMPACT_MENU_GROUP_HEADING_CLASS, inset && "pl-8", className)}
  {...restProps}
/>
