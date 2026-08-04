<script lang="ts">
  import { DropdownMenu as DropdownMenuPrimitive } from "bits-ui";
  import { COMPACT_MENU_GROUP_HEADING_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    inset,
    ...restProps
  }: DropdownMenuPrimitive.GroupHeadingProps & {
    inset?: boolean;
  } = $props();
</script>

<DropdownMenuPrimitive.GroupHeading
  bind:ref
  class={cn(COMPACT_MENU_GROUP_HEADING_CLASS, inset && "pl-8", className)}
  {...restProps}
/>
