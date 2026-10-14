<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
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
    "aria-label"?: string;
    [dataAttribute: `data-${string}`]: string | boolean | undefined;
  }

  const {
    children,
    class: className = undefined,
    contextMenuClass = undefined,
    dropdownClass = undefined,
    ...rest
  }: Props = $props();
</script>

{#if sheet}
  <Drawer.Trigger
    {...rest}
    class={cn("flex w-full min-h-11 items-center rounded-lg px-3 py-2.5 text-base text-primary outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5 [&_svg]:shrink-0", contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className))}
  >
    {@render children?.()}
    <ChevronRight class="ml-auto" />
  </Drawer.Trigger>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.SubTrigger {...rest} class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.SubTrigger>
{:else}
  <Dropdown.SubTrigger {...rest} class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.SubTrigger>
{/if}
