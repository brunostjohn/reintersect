<script module lang="ts">
  interface ActiveDropdown {
    close: () => void;
  }

  interface DropdownOrContextMenuState {
    triggerElement: HTMLButtonElement | null;
  }

  // The hybrid trigger stops propagation to protect ancestor links, so Bits cannot always observe
  // the interaction that opens another root. Track the explicit exclusivity contract here.
  const activeDropdowns = new WeakMap<Document, ActiveDropdown>();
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
  import { ContextMenu, Dropdown } from "#lib/components/ui/index.js";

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

  const dropdownRegistration = { close: closeDropdown };

  const onInteractOutside = (e: MouseEvent) => {
    e.preventDefault();

    if (e.target instanceof Node && dropdownOrContextMenu.triggerElement?.contains(e.target)) {
      return;
    }

    closeDropdown();
  };

  setContext(onInteractOutsideContextKey, onInteractOutside);

  $effect(() => {
    const { triggerElement } = dropdownOrContextMenu;
    if (!(exclusive && dropdownOpen && triggerElement)) return;

    const { ownerDocument } = triggerElement;
    const activeDropdown = activeDropdowns.get(ownerDocument);
    if (activeDropdown && activeDropdown !== dropdownRegistration) {
      activeDropdown.close();
    }

    activeDropdowns.set(ownerDocument, dropdownRegistration);

    return () => {
      if (activeDropdowns.get(ownerDocument) === dropdownRegistration) {
        activeDropdowns.delete(ownerDocument);
      }
    };
  });

  $effect(() => {
    if (!contextMenuOpen) {
      contextMenuInvocation.clear();
    }
  });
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
  <DropdownMenuContext> {@render children?.()} </DropdownMenuContext>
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
