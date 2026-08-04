<script lang="ts">
  import * as DropdownContextMenu from "./";

  const invocation = DropdownContextMenu.useContextMenuInvocation();
</script>

<span data-testid="invocation-state">{invocation.current ? "captured" : "cleared"}</span>
