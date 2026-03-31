<script lang="ts">
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu, Dropdown } from "$lib/components/ui";

  const contextOrDropdown = whichOne();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Separator />
{:else}
  <Dropdown.Separator />
{/if}
