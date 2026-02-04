<script lang="ts">
  import { ContextMenu, Dropdown } from "$lib/components/ui";
  import type { Snippet } from "svelte";
  import { whichOne } from "./utils/validateContext";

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
  <Dropdown.Shortcut class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.Shortcut>
{/if}
