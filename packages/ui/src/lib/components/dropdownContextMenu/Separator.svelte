<script lang="ts">
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { cn } from "#lib/utils.js";
  import { useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

  interface Props {
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  const { class: className, contextMenuClass, dropdownClass }: Props = $props();
</script>

{#if sheet}
  <hr
    class={cn("mx-3 my-2 border-card-foreground/10", contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className))}
  >
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.Separator class={contextMenuClass ?? className} />
{:else}
  <Dropdown.Separator class={dropdownClass ?? className} />
{/if}
