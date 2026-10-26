<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { setActionSheetSubTitle, useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

  interface Props {
    children?: Snippet;
    mobileTitle?: string;
    onOpenChange?: (open: boolean) => void;
  }

  const { children, mobileTitle = m.ui_action_sheet_sub_title(), onOpenChange }: Props = $props();

  let open = $state(false);

  setActionSheetSubTitle(() => mobileTitle);
</script>

{#if sheet}
  <Drawer.NestedRoot
    bind:open={() => open && !sheet.closing, (value) => (open = value)}
    {onOpenChange}
    >{@render children?.()}</Drawer.NestedRoot
  >
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.Sub {onOpenChange}> {@render children?.()} </ContextMenu.Sub>
{:else}
  <Dropdown.Sub {onOpenChange}> {@render children?.()} </Dropdown.Sub>
{/if}
