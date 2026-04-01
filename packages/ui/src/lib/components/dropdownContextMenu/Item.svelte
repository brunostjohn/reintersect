<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu, Dropdown } from "$lib/components/ui";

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
  }

  let {
    children,
    disabled = false,
    contextMenuDisabled = false,
    dropdownDisabled = false,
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
    contextMenuCloseOnSelect = true,
    dropdownCloseOnSelect = true,
    contextMenuRef = $bindable(null),
    dropdownRef = $bindable(null),
    onlyDropdown = false,
    onlyContextMenu = false,
  }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu" && !onlyDropdown}
  <ContextMenu.Item
    disabled={contextMenuDisabled ?? disabled}
    textValue={contextMenuTextValue ?? textValue}
    onSelect={contextMenuOnSelect ?? onSelect}
    closeOnSelect={contextMenuCloseOnSelect ?? closeOnSelect}
    bind:ref={contextMenuRef}
    class={contextMenuClass ?? className}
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
    class={dropdownClass ?? className}
  >
    {@render children?.()}
  </Dropdown.Item>
{/if}
