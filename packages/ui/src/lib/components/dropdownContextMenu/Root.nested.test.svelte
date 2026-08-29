<script lang="ts">
  import * as DropdownContextMenu from "./";
</script>

<DropdownContextMenu.Root exclusive>
  <DropdownContextMenu.Area>
    <div>
      <DropdownContextMenu.Root exclusive>
        <DropdownContextMenu.Area>
          <DropdownContextMenu.Button>Inner menu</DropdownContextMenu.Button>
        </DropdownContextMenu.Area>
        <DropdownContextMenu.Content>
          <DropdownContextMenu.Item>Inner action</DropdownContextMenu.Item>
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    </div>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Outer action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
