<script lang="ts">
  import { ContextMenu, Dropdown } from "$lib/components/ui";
  import { whichOne } from "./utils/validateContext";

  const contextOrDropdown = whichOne();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Separator />
{:else}
  <Dropdown.Separator />
{/if}
