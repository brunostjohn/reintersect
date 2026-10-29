<script lang="ts">
  import * as DropdownContextMenu from "./";
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Button>Lone menu</DropdownContextMenu.Button>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Lone action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Button>
    {#snippet child({ props })}
      <button {...props} type="button">Custom menu</button>
    {/snippet}
  </DropdownContextMenu.Button>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Custom action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Area menu</DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Area action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
