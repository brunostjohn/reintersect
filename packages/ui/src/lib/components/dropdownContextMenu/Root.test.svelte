<script lang="ts">
  import * as DropdownContextMenu from "./";

  interface Props {
    exclusive?: boolean;
    onFirstContextOpenChange?: (open: boolean) => void;
    onFirstOpenChange?: (open: boolean) => void;
    onParentClick?: () => void;
  }

  const { exclusive, onFirstContextOpenChange, onFirstOpenChange, onParentClick }: Props = $props();
</script>

<button type="button" data-testid="outside">Outside</button>

<a href="/target" onclick={onParentClick}>
  <DropdownContextMenu.Root
    {exclusive}
    onContextMenuOpenChange={onFirstContextOpenChange}
    onDropdownOpenChange={onFirstOpenChange}
  >
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>First menu</DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content>
      <DropdownContextMenu.Item>First action</DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</a>

<DropdownContextMenu.Root {exclusive}>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Second menu</DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Second action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
