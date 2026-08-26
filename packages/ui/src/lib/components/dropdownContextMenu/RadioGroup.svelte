<script lang="ts">
  import {
    ContextMenu as ContextMenuPrimitive,
    DropdownMenu as DropdownMenuPrimitive,
  } from "bits-ui";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";

  const contextOrDropdown = whichOne();

  let {
    ref = $bindable(null),
    value = $bindable(),
    children,
    ...restProps
  }: DropdownMenuPrimitive.RadioGroupProps = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenuPrimitive.RadioGroup bind:ref bind:value {...restProps}>
    {@render children?.()}
  </ContextMenuPrimitive.RadioGroup>
{:else}
  <DropdownMenuPrimitive.RadioGroup bind:ref bind:value {...restProps}>
    {@render children?.()}
  </DropdownMenuPrimitive.RadioGroup>
{/if}
