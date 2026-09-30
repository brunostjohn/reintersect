<script lang="ts">
  import type { Snippet } from "svelte";
  import Check from "@lucide/svelte/icons/check";
  import Minus from "@lucide/svelte/icons/minus";
  import { DropdownMenu as DropdownMenuPrimitive, type WithoutChildrenOrChild } from "bits-ui";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    checked = $bindable(false),
    indeterminate = $bindable(false),
    closeOnSelect = false,
    class: className,
    children: childrenProp,
    ...restProps
  }: WithoutChildrenOrChild<DropdownMenuPrimitive.CheckboxItemProps> & {
    children?: Snippet;
  } = $props();
</script>

<DropdownMenuPrimitive.CheckboxItem
  bind:ref
  bind:checked
  bind:indeterminate
  {closeOnSelect}
  class={cn(
    COMPACT_MENU_ITEM_CLASS,
    className
  )}
  {...restProps}
>
  {#snippet children({ checked, indeterminate })}
    {@render childrenProp?.()}
    {#if indeterminate}
      <Minus class="ml-auto" />
    {:else}
      <Check class={cn("ml-auto", !checked && "text-transparent")} />
    {/if}
  {/snippet}
</DropdownMenuPrimitive.CheckboxItem>
