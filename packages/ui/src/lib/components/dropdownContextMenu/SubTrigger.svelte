<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";

  const contextOrDropdown = whichOne();

  interface Props {
    children?: Snippet;
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  const {
    children,
    class: className = undefined,
    contextMenuClass = undefined,
    dropdownClass = undefined,
  }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.SubTrigger class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.SubTrigger>
{:else}
  <Dropdown.SubTrigger class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.SubTrigger>
{/if}
