<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";

  interface Props {
    children?: Snippet;
  }

  const { children }: Props = $props();
  const contextOrDropdown = whichOne();
</script>

{#if contextOrDropdown === "contextMenu"}
  {@render children?.()}
{/if}
