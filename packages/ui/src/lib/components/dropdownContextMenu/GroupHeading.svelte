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
  <ContextMenu.GroupHeading class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.GroupHeading>
{:else}
  <Dropdown.GroupHeading class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.GroupHeading>
{/if}
