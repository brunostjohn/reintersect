<script lang="ts">
  import type { Separator as SeparatorPrimitive } from "bits-ui";
  import { COMPACT_MENU_SEPARATOR_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { Separator } from "#lib/components/ui/separator/index.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: SeparatorPrimitive.RootProps = $props();
</script>

<Separator bind:ref class={cn(COMPACT_MENU_SEPARATOR_CLASS, "w-auto", className)} {...restProps} />
