<script lang="ts">
  import {
    ContextMenu as ContextMenuPrimitive,
    DropdownMenu as DropdownMenuPrimitive,
    type WithoutChild,
  } from "bits-ui";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";
  import { useActionSheet, useActionSheetRadio } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();
  const radio = useActionSheetRadio();
  const inputId = $props.id();

  let {
    ref = $bindable(null),
    class: className,
    children: childrenProp,
    value,
    disabled,
    closeOnSelect = true,
    onSelect,
    ...restProps
  }: WithoutChild<DropdownMenuPrimitive.RadioItemProps> = $props();
</script>

{#if sheet}
  <!-- biome-ignore lint/a11y/noLabelWithoutControl: The children snippet supplies the associated radio label. -->
  <label
    for={inputId}
    class={cn("flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base leading-6 text-primary hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring", disabled && "pointer-events-none opacity-50", className)}
  >
    <input
      id={inputId}
      type="radio"
      class="sr-only"
      name={radio.name}
      {value}
      {disabled}
      checked={radio.value === value}
      onclick={(event) => {
        onSelect?.(event);
        if (event.defaultPrevented) return;
        radio.select(value);
        if (closeOnSelect) sheet.close();
      }}
    >
    {@render childrenProp?.({ checked: radio.value === value })}
  </label>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenuPrimitive.RadioItem
    bind:ref
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {value}
    {disabled}
    {closeOnSelect}
    {onSelect}
    {...restProps}
  >
    {#snippet children({ checked })}
      {@render childrenProp?.({ checked })}
    {/snippet}
  </ContextMenuPrimitive.RadioItem>
{:else}
  <DropdownMenuPrimitive.RadioItem
    bind:ref
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {value}
    {disabled}
    {closeOnSelect}
    {onSelect}
    {...restProps}
  >
    {#snippet children({ checked })}
      {@render childrenProp?.({ checked })}
    {/snippet}
  </DropdownMenuPrimitive.RadioItem>
{/if}
