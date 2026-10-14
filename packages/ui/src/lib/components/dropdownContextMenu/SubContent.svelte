<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { m } from "@reintersect/copy/messages";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Drawer from "#lib/components/ui/drawer/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { useActionSheet, useActionSheetSubTitle } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();
  const title = useActionSheetSubTitle();

  interface Props {
    children?: Snippet;
    mobileDescription?: string;
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  const {
    children,
    mobileDescription,
    class: className = undefined,
    contextMenuClass = undefined,
    dropdownClass = undefined,
  }: Props = $props();
</script>

{#if sheet}
  <Drawer.Content
    class="h-[calc(var(--viewport-height,100dvh)*0.92)] max-h-[calc(var(--viewport-height,100dvh)-env(safe-area-inset-top)-0.75rem)] outline-none"
  >
    <div
      class="flex shrink-0 items-center gap-2 border-b px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <Drawer.Close
        class="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={m.ui_action_sheet_back_to_actions()}
      >
        <ArrowLeft class="size-5" />
      </Drawer.Close>
      <Drawer.Title class="text-lg font-semibold">{title()}</Drawer.Title>
    </div>
    {#if !mobileDescription}
      <Drawer.Description class="sr-only">{m.ui_action_sheet_sub_description()}</Drawer.Description>
    {/if}
    <div
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-3 pb-[max(0.5rem,var(--viewport-safe-bottom,env(safe-area-inset-bottom)))]"
    >
      {#if mobileDescription}
        <Drawer.Description class="px-3 pb-3 text-sm leading-relaxed text-muted-foreground"
          >{mobileDescription}</Drawer.Description
        >
      {/if}
      <div
        class={contextOrDropdown === "contextMenu" ? (contextMenuClass ?? className) : (dropdownClass ?? className)}
      >
        {@render children?.()}
      </div>
    </div>
  </Drawer.Content>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenu.SubContent class={contextMenuClass ?? className}>
    {@render children?.()}
  </ContextMenu.SubContent>
{:else}
  <Dropdown.SubContent class={dropdownClass ?? className}>
    {@render children?.()}
  </Dropdown.SubContent>
{/if}
