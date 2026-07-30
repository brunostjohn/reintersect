<script lang="ts">
  import type { Snippet } from "svelte";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";
  import { cn } from "#lib/utils.js";

  const COMPACT_SUB_TRIGGER_CLASS =
    "flex cursor-default select-none items-center gap-0 rounded-lg px-2 py-1.5 text-xs font-normal leading-5 text-primary outline-none transition-colors data-[highlighted]:bg-muted/50 data-[state=open]:bg-muted/50 data-[highlighted]:text-primary data-[state=open]:text-primary max-md:min-h-10 max-md:px-3 max-md:py-2.5 max-md:text-base [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0 max-md:[&_svg]:size-5";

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
  <ContextMenu.SubTrigger class={cn(COMPACT_SUB_TRIGGER_CLASS, contextMenuClass ?? className)}>
    {@render children?.()}
  </ContextMenu.SubTrigger>
{:else}
  <Dropdown.SubTrigger class={cn(COMPACT_SUB_TRIGGER_CLASS, dropdownClass ?? className)}>
    {@render children?.()}
  </Dropdown.SubTrigger>
{/if}
