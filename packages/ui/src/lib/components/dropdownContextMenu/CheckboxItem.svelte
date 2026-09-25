<script lang="ts">
  import type { Snippet } from "svelte";
  import Check from "@lucide/svelte/icons/check";
  import {
    ContextMenu as ContextMenuPrimitive,
    DropdownMenu as DropdownMenuPrimitive,
  } from "bits-ui";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { COMPACT_MENU_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";
  import { useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

  interface Props {
    checked: boolean;
    onCheckedChange?: (checked: boolean) => void;
    closeOnSelect?: boolean;
    disabled?: boolean;
    textValue?: string;
    class?: string;
    children?: Snippet;
  }

  const {
    checked,
    onCheckedChange,
    closeOnSelect = false,
    disabled = false,
    textValue,
    class: className,
    children: childrenProp,
  }: Props = $props();
</script>

{#snippet indicator(isChecked: boolean)}
  <span data-slot="checkbox-indicator" class="ml-auto flex shrink-0 items-center pl-3">
    <Check class={cn(!isChecked && "text-transparent")} />
  </span>
{/snippet}

{#if sheet}
  <button
    type="button"
    role="menuitemcheckbox"
    aria-checked={checked}
    {disabled}
    class={cn(
      "flex min-h-11 w-full items-center rounded-lg px-3 py-2.5 text-left text-base leading-6 text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
      className
    )}
    onclick={() => {
      if (closeOnSelect) sheet.close();
      onCheckedChange?.(!checked);
    }}
  >
    {@render childrenProp?.()}
    {@render indicator(checked)}
  </button>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenuPrimitive.CheckboxItem
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {checked}
    {onCheckedChange}
    {closeOnSelect}
    {disabled}
    {textValue}
  >
    {#snippet children({ checked: isChecked })}
      {@render childrenProp?.()}
      {@render indicator(isChecked)}
    {/snippet}
  </ContextMenuPrimitive.CheckboxItem>
{:else}
  <DropdownMenuPrimitive.CheckboxItem
    class={cn(COMPACT_MENU_ITEM_CLASS, className)}
    {checked}
    {onCheckedChange}
    {closeOnSelect}
    {disabled}
    {textValue}
  >
    {#snippet children({ checked: isChecked })}
      {@render childrenProp?.()}
      {@render indicator(isChecked)}
    {/snippet}
  </DropdownMenuPrimitive.CheckboxItem>
{/if}
