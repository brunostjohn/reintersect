<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";

  const contextOrDropdown = whichOne();

  interface Props {
    children?: Snippet;
  }

  const { children }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Sub> {@render children?.()} </ContextMenu.Sub>
{:else}
  <Dropdown.Sub> {@render children?.()} </Dropdown.Sub>
{/if}
