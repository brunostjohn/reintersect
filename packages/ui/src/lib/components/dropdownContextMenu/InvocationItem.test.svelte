<script lang="ts">
  import * as DropdownContextMenu from "./";

  const invocation = DropdownContextMenu.useContextMenuInvocation();
</script>

{#if invocation.current}
  <DropdownContextMenu.Item>Custom action</DropdownContextMenu.Item>
{/if}
