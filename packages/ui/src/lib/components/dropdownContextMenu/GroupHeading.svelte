<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { cn } from "#lib/utils.js";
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
  <p
    class={cn("px-3 py-1 text-sm text-muted-foreground", contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className))}
  >
    {@render children?.()}
  </p>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.GroupHeading class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.GroupHeading>
{:else}
  <Dropdown.GroupHeading class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.GroupHeading>
{/if}
