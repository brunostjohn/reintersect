<script lang="ts">
  import * as DropdownContextMenu from "./";

  interface Props {
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
  }

  let { contextMenuOpen = $bindable(false), dropdownOpen = $bindable(false) }: Props = $props();

  let subscribed = $state(false);
</script>

<DropdownContextMenu.Root bind:contextMenuOpen bind:dropdownOpen>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Stream options</DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content preventScroll={false}>
    <DropdownContextMenu.CheckboxItem
      checked={subscribed}
      onCheckedChange={(next) => {
        subscribed = next;
      }}
    >
      <span data-testid="checkbox-label">Subscribed</span>
    </DropdownContextMenu.CheckboxItem>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<output data-testid="subscribed">{subscribed}</output>
