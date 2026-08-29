<script lang="ts">
  import * as DropdownContextMenu from "./";
</script>

<DropdownContextMenu.Root exclusive>
  <DropdownContextMenu.Area>
    <!-- biome-ignore lint/a11y/noStaticElementInteractions: propagation guard, not a control -->
    <div class="contents" role="presentation" oncontextmenu={(event) => event.stopPropagation()}>
      <DropdownContextMenu.Root exclusive>
        <DropdownContextMenu.Area>
          <button type="button">Inner row</button>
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
