<script lang="ts">
  import * as DropdownContextMenu from "./";

  interface Props {
    closeOnSelect?: boolean;
    onSelect?: () => void;
  }

  const { closeOnSelect, onSelect }: Props = $props();
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Dropdown menu</DropdownContextMenu.Button>
    <span data-testid="context-target">Context target</span>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content>
    <DropdownContextMenu.Sub>
      <DropdownContextMenu.SubTrigger>Mute notifications</DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent>
        <DropdownContextMenu.Item {closeOnSelect} {onSelect}>One hour</DropdownContextMenu.Item>
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
