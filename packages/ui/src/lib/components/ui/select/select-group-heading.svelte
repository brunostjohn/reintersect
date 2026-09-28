<script lang="ts">
  import { Select as SelectPrimitive } from "bits-ui";
  import { COMPACT_MENU_GROUP_HEADING_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: SelectPrimitive.GroupHeadingProps = $props();
</script>

<SelectPrimitive.GroupHeading
  bind:ref
  class={cn(COMPACT_MENU_GROUP_HEADING_CLASS, className)}
  {...restProps}
/>
