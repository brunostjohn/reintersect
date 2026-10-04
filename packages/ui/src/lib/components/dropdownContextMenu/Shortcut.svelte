<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";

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
  <ContextMenu.Shortcut class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.Shortcut>
{:else}
  <Dropdown.Shortcut class={dropdownClass ?? className}> {@render children?.()} </Dropdown.Shortcut>
{/if}
