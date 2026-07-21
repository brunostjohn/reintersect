<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu, Dropdown } from "$lib/components/ui";
  import { COMPACT_MENU_CONTENT_CLASS } from "$lib/components/ui/menuAppearance";
  import { cn } from "$lib/utils";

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
  <ContextMenu.SubContent class={cn(COMPACT_MENU_CONTENT_CLASS, contextMenuClass ?? className)}>
    {@render children?.()}
  </ContextMenu.SubContent>
{:else}
  <Dropdown.SubContent class={cn(COMPACT_MENU_CONTENT_CLASS, dropdownClass ?? className)}>
    {@render children?.()}
  </Dropdown.SubContent>
{/if}
