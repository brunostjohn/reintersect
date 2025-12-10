<script lang="ts">
  import * as DropdownContextMenu from "./";
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area
    class="flex h-[150px] w-[300px] items-center justify-center rounded-md border border-dashed text-sm"
  >
    Haii

    <DropdownContextMenu.Button />
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Item 1</DropdownContextMenu.Item>
    <DropdownContextMenu.Item>Item 2</DropdownContextMenu.Item>
    <DropdownContextMenu.Item>Item 3</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
