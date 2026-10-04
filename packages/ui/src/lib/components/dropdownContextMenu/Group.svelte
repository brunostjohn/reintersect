<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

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

{#if sheet}
  <div
    class={contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className)}
  >
    {@render children?.()}
  </div>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.Group class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.Group>
{:else}
  <Dropdown.Group class={dropdownClass ?? className}> {@render children?.()} </Dropdown.Group>
{/if}
