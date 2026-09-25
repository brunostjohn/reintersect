<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";
  import { setActionSheetSubTitle, useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();

  interface Props {
    children?: Snippet;
    mobileTitle?: string;
  }

  const { children, mobileTitle = m.ui_action_sheet_sub_title() }: Props = $props();

  setActionSheetSubTitle(() => mobileTitle);
</script>

{#if sheet}
  <Drawer.NestedRoot>{@render children?.()}</Drawer.NestedRoot>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.Sub> {@render children?.()} </ContextMenu.Sub>
{:else}
  <Dropdown.Sub> {@render children?.()} </Dropdown.Sub>
{/if}
