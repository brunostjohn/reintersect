<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu, Dropdown } from "$lib/components/ui";
  import { cn } from "$lib/utils";

  const COMPACT_ITEM_CLASS =
    "relative flex cursor-default select-none items-center gap-0 rounded-lg px-2 py-1.5 text-xs font-normal leading-5 text-primary outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary data-[disabled]:opacity-50 max-md:min-h-10 max-md:px-3 max-md:py-2.5 max-md:text-base [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0 max-md:[&_svg]:size-5";

  const DESTRUCTIVE_ITEM_CLASS =
    "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-destructive-foreground dark:data-[highlighted]:text-destructive-foreground";

  const contextOrDropdown = whichOne();

  interface Props {
    children?: Snippet;
    disabled?: boolean;
    contextMenuDisabled?: boolean;
    dropdownDisabled?: boolean;
    textValue?: string;
    contextMenuTextValue?: string;
    dropdownTextValue?: string;
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
    onSelect?: () => void;
    contextMenuOnSelect?: () => void;
    dropdownOnSelect?: () => void;
    closeOnSelect?: boolean;
    contextMenuCloseOnSelect?: boolean;
    dropdownCloseOnSelect?: boolean;
    contextMenuRef?: HTMLDivElement | null;
    dropdownRef?: HTMLDivElement | null;
    onlyDropdown?: boolean;
    onlyContextMenu?: boolean;
    destructive?: boolean;
  }

  let {
    children,
    disabled = false,
    contextMenuDisabled,
    dropdownDisabled,
    textValue = undefined,
    contextMenuTextValue = undefined,
    dropdownTextValue = undefined,
    class: className = undefined,
    contextMenuClass = undefined,
    dropdownClass = undefined,
    onSelect = undefined,
    contextMenuOnSelect = undefined,
    dropdownOnSelect = undefined,
    closeOnSelect = true,
    contextMenuCloseOnSelect,
    dropdownCloseOnSelect,
    contextMenuRef = $bindable(null),
    dropdownRef = $bindable(null),
    onlyDropdown = false,
    onlyContextMenu = false,
    destructive = false,
  }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu" && !onlyDropdown}
  <ContextMenu.Item
    disabled={contextMenuDisabled ?? disabled}
    textValue={contextMenuTextValue ?? textValue}
    onSelect={contextMenuOnSelect ?? onSelect}
    closeOnSelect={contextMenuCloseOnSelect ?? closeOnSelect}
    bind:ref={contextMenuRef}
    class={cn(
      COMPACT_ITEM_CLASS,
      destructive && DESTRUCTIVE_ITEM_CLASS,
      contextMenuClass ?? className,
    )}
  >
    {@render children?.()}
  </ContextMenu.Item>
{:else if contextOrDropdown === "dropdownMenu" && !onlyContextMenu}
  <Dropdown.Item
    disabled={dropdownDisabled ?? disabled}
    textValue={dropdownTextValue ?? textValue}
    onSelect={dropdownOnSelect ?? onSelect}
    closeOnSelect={dropdownCloseOnSelect ?? closeOnSelect}
    bind:ref={dropdownRef}
    class={cn(
      COMPACT_ITEM_CLASS,
      destructive && DESTRUCTIVE_ITEM_CLASS,
      dropdownClass ?? className,
    )}
  >
    {@render children?.()}
  </Dropdown.Item>
{/if}
