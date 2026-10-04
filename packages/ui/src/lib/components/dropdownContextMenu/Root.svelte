<script module lang="ts">
  interface ActiveMenu {
    close: () => void;
  }

  interface DropdownOrContextMenuState {
    triggerElement: HTMLButtonElement | null;
  }

  // The hybrid trigger stops propagation to protect ancestor links, so Bits cannot always observe
  // the interaction that opens another root. Track the explicit exclusivity contract here.
  const activeMenus = new WeakMap<Document, ActiveMenu>();
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import ContextMenuContext from "#lib/components/dropdownContextMenu/utils/ContextMenuContext.svelte";
  import {
    contextMenuInvocationContextKey,
    dropdownOrContextMenuContextKey,
    onInteractOutsideContextKey,
  } from "#lib/components/dropdownContextMenu/utils/contextKeys.js";
  import { createContextMenuInvocationState } from "#lib/components/dropdownContextMenu/utils/contextMenuInvocationState.svelte.js";
  import DropdownMenuContext from "#lib/components/dropdownContextMenu/utils/DropdownMenuContext.svelte";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import { setMenuOpenState } from "./actionSheet";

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

  const dropdownOrContextMenu = $state<DropdownOrContextMenuState>({
    triggerElement: null,
  });

  const contextMenuInvocation = createContextMenuInvocationState();

  setContext(dropdownOrContextMenuContextKey, dropdownOrContextMenu);
  setContext(contextMenuInvocationContextKey, contextMenuInvocation);

  const closeDropdown = () => {
    if (!dropdownOpen) return;

    dropdownOpen = false;
    onDropdownOpenChange?.(false);
  };

  const closeContextMenu = () => {
    if (!contextMenuOpen) return;

    contextMenuOpen = false;
    onContextMenuOpenChange?.(false);
  };

  const closeMenu = () => {
    closeDropdown();
    closeContextMenu();
  };

  setMenuOpenState({
    get dropdownOpen() {
      return dropdownOpen;
    },
    get contextMenuOpen() {
      return contextMenuOpen;
    },
    close: closeMenu,
  });

  const menuRegistration = { close: closeMenu };

  const onInteractOutside = (e: MouseEvent) => {
    e.preventDefault();

    if (e.target instanceof Node && dropdownOrContextMenu.triggerElement?.contains(e.target)) {
      return;
    }

    closeDropdown();
  };

  setContext(onInteractOutsideContextKey, onInteractOutside);

  $effect(() => {
    if (!(exclusive && (dropdownOpen || contextMenuOpen))) return;

    const ownerDocument =
      dropdownOrContextMenu.triggerElement?.ownerDocument ??
      contextMenuInvocation.current?.trigger.ownerDocument;
    if (!ownerDocument) return;

    const activeMenu = activeMenus.get(ownerDocument);
    if (activeMenu && activeMenu !== menuRegistration) {
      activeMenu.close();
    }

    activeMenus.set(ownerDocument, menuRegistration);

    return () => {
      if (activeMenus.get(ownerDocument) === menuRegistration) {
        activeMenus.delete(ownerDocument);
      }
    };
  });
</script>

{#if dropdownOpen}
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
    <DropdownMenuContext> {@render children?.()} </DropdownMenuContext>
  </Dropdown.Root>
{/if}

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
