<script lang="ts">
  import * as DropdownContextMenu from "./";

  type MenuMode = "contextMenu" | "dropdownMenu";

  interface Props {
    mode: MenuMode;
    disabled?: boolean;
    contextMenuDisabled?: boolean;
    dropdownDisabled?: boolean;
    closeOnSelect?: boolean;
    contextMenuCloseOnSelect?: boolean;
    dropdownCloseOnSelect?: boolean;
    onSelect?: () => void;
    onlyDropdown?: boolean;
    onlyContextMenu?: boolean;
    describedBy?: string;
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
  }

  let {
    mode,
    disabled,
    contextMenuDisabled,
    dropdownDisabled,
    closeOnSelect,
    contextMenuCloseOnSelect,
    dropdownCloseOnSelect,
    onSelect,
    onlyDropdown,
    onlyContextMenu,
    describedBy,
    contextMenuOpen = $bindable(false),
    dropdownOpen = $bindable(false),
  }: Props = $props();
</script>

<DropdownContextMenu.Root bind:contextMenuOpen bind:dropdownOpen>
  <DropdownContextMenu.Area>
    <span data-testid="context-target">Target</span>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content preventScroll={false}>
    <DropdownContextMenu.Item
      {disabled}
      {contextMenuDisabled}
      {dropdownDisabled}
      {closeOnSelect}
      {contextMenuCloseOnSelect}
      {dropdownCloseOnSelect}
      {onSelect}
      {onlyDropdown}
      {onlyContextMenu}
      {describedBy}
    >
      Action
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<output data-testid="open-state">
  {mode === "contextMenu" ? contextMenuOpen : dropdownOpen}
</output>
