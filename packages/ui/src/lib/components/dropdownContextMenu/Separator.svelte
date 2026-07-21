<script lang="ts">
  import { whichOne } from "$lib/components/dropdownContextMenu/utils/validateContext";
  import { ContextMenu, Dropdown } from "$lib/components/ui";
  import { cn } from "$lib/utils";

  const COMPACT_SEPARATOR_CLASS = "mx-1 my-0 h-px bg-card-foreground/10";

  const contextOrDropdown = whichOne();

  interface Props {
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  const { class: className, contextMenuClass, dropdownClass }: Props = $props();
</script>

{#if contextOrDropdown === "contextMenu"}
  <ContextMenu.Separator class={cn(COMPACT_SEPARATOR_CLASS, contextMenuClass ?? className)} />
{:else}
  <Dropdown.Separator class={cn(COMPACT_SEPARATOR_CLASS, dropdownClass ?? className)} />
{/if}
