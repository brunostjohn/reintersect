<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import { Select as SelectPrimitive, type WithoutChild } from "bits-ui";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    value,
    label,
    children: childrenProp,
    ...restProps
  }: WithoutChild<SelectPrimitive.ItemProps> = $props();
</script>

<SelectPrimitive.Item
  bind:ref
  {value}
  class={cn(
    COMPACT_MENU_ITEM_CLASS,
    "w-full gap-2",
    className
  )}
  {...restProps}
>
  {#snippet children({ selected, highlighted })}
    {#if childrenProp}
      {@render childrenProp({ selected, highlighted })}
    {:else}
      {label || value}
    {/if}
    <Check class={cn("ml-auto", !selected && "text-transparent")} />
  {/snippet}
</SelectPrimitive.Item>
