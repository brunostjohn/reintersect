<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS } from "#lib/components/ui/menuAppearance.js";
  import { cn } from "#lib/utils.js";
  import { useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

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
    deferSelectUntilClosed?: boolean;
    contextMenuCloseOnSelect?: boolean;
    dropdownCloseOnSelect?: boolean;
    contextMenuRef?: HTMLDivElement | null;
    dropdownRef?: HTMLDivElement | null;
    onlyDropdown?: boolean;
    onlyContextMenu?: boolean;
    destructive?: boolean;
    describedBy?: string;
    "aria-label"?: string;
    [dataAttribute: `data-${string}`]: string | boolean | undefined;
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
    deferSelectUntilClosed = false,
    contextMenuCloseOnSelect,
    dropdownCloseOnSelect,
    contextMenuRef = $bindable(null),
    dropdownRef = $bindable(null),
    onlyDropdown = false,
    onlyContextMenu = false,
    destructive = false,
    describedBy = undefined,
    ...rest
  }: Props = $props();
</script>

{#if sheet && ((contextOrDropdown === "contextMenu" && !onlyDropdown) || (contextOrDropdown === "dropdownMenu" && !onlyContextMenu))}
  <button
    {...rest}
    type="button"
    disabled={contextOrDropdown === "contextMenu"
      ? (contextMenuDisabled ?? disabled)
      : (dropdownDisabled ?? disabled)}
    class={cn(
      "flex min-h-11 w-full items-center rounded-lg px-3 py-2.5 text-left text-base leading-6 text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
      destructive &&
        cn(COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS, "hover:bg-destructive/10 focus-visible:bg-destructive/10"),
      contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className)
    )}
    aria-describedby={describedBy}
    onclick={() => {
      const shouldClose = contextOrDropdown === "contextMenu"
        ? (contextMenuCloseOnSelect ?? closeOnSelect)
        : (dropdownCloseOnSelect ?? closeOnSelect);
      const select = contextOrDropdown === "contextMenu"
        ? (contextMenuOnSelect ?? onSelect)
        : (dropdownOnSelect ?? onSelect);

      if (shouldClose && deferSelectUntilClosed) {
        sheet.close(select);
      } else {
        if (shouldClose) sheet.close();
        select?.();
      }
    }}
  >
    {@render children?.()}
  </button>
{:else if !sheet && contextOrDropdown === "contextMenu" && !onlyDropdown}
  <ContextMenu.Item
    {...rest}
    disabled={contextMenuDisabled ?? disabled}
    textValue={contextMenuTextValue ?? textValue}
    onSelect={contextMenuOnSelect ?? onSelect}
    closeOnSelect={contextMenuCloseOnSelect ?? closeOnSelect}
    bind:ref={contextMenuRef}
    class={cn(destructive && COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS, contextMenuClass ?? className)}
    aria-describedby={describedBy}
  >
    {@render children?.()}
  </ContextMenu.Item>
{:else if !sheet && contextOrDropdown === "dropdownMenu" && !onlyContextMenu}
  <Dropdown.Item
    {...rest}
    disabled={dropdownDisabled ?? disabled}
    textValue={dropdownTextValue ?? textValue}
    onSelect={dropdownOnSelect ?? onSelect}
    closeOnSelect={dropdownCloseOnSelect ?? closeOnSelect}
    bind:ref={dropdownRef}
    class={cn(destructive && COMPACT_MENU_DESTRUCTIVE_ITEM_CLASS, dropdownClass ?? className)}
    aria-describedby={describedBy}
  >
    {@render children?.()}
  </Dropdown.Item>
{/if}
