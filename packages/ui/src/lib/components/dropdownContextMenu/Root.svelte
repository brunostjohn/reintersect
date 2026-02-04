<script lang="ts">
  import { Dropdown, ContextMenu } from "$lib/components/ui";
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";

  import DropdownMenuContext from "./utils/DropdownMenuContext.svelte";
  import ContextMenuContext from "./utils/ContextMenuContext.svelte";
  import {
    dropdownOrContextMenuContextKey,
    onInteractOutsideContextKey,
  } from "./utils/contextKeys";

  interface Props {
    children?: Snippet;
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
    onDropdownOpenChange?: (open: boolean) => void;
    onContextMenuOpenChange?: (open: boolean) => void;
    dir?: "ltr" | "rtl";
    exclusive?: boolean;
  }

  let {
    children,
    contextMenuOpen = $bindable(false),
    dropdownOpen = $bindable(false),
    onDropdownOpenChange,
    onContextMenuOpenChange,
    dir = "ltr",
    exclusive = true,
  }: Props = $props();

  const dropdownOrContextMenu = $state({
    triggerElement: null,
  });

  setContext(dropdownOrContextMenuContextKey, dropdownOrContextMenu);

  const onInteractOutside = (e: MouseEvent) => {
    e.preventDefault();

    if (e.target instanceof HTMLButtonElement && e.target.dataset.dropdownButton) {
      return;
    }

    dropdownOpen = false;
    onDropdownOpenChange?.(false);
  };

  setContext(onInteractOutsideContextKey, onInteractOutside);
</script>

<Dropdown.Root
  bind:open={dropdownOpen}
  onOpenChange={(open) => {
    if (contextMenuOpen && exclusive) {
      contextMenuOpen = false;
    }

    onDropdownOpenChange?.(open);
  }}
  {dir}
>
  <DropdownMenuContext>
    {@render children?.()}
  </DropdownMenuContext>
</Dropdown.Root>

<ContextMenu.Root
  bind:open={contextMenuOpen}
  onOpenChange={(open) => {
    if (dropdownOpen && exclusive) {
      dropdownOpen = false;
    }

    onContextMenuOpenChange?.(open);
  }}
  {dir}
>
  <ContextMenuContext
    triggerDropdown={() => {
      dropdownOpen = !dropdownOpen;
    }}
  >
    {@render children?.()}
  </ContextMenuContext>
</ContextMenu.Root>
