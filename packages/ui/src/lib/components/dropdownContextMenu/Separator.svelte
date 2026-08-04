<script lang="ts">
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";

  const contextOrDropdown = whichOne();

  interface Props {
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  const { class: className, contextMenuClass, dropdownClass }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Separator class={contextMenuClass ?? className} />
{:else}
  <Dropdown.Separator class={dropdownClass ?? className} />
{/if}
