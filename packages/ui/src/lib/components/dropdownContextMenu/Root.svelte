<script lang="ts">
  import { Dropdown, ContextMenu } from "$lib/components/ui";
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";

  import DropdownMenuContext from "./utils/DropdownMenuContext.svelte";
  import ContextMenuContext from "./utils/ContextMenuContext.svelte";
  import { dropdownOrContextMenuContextKey } from "./utils/contextKeys";

  interface Props {
    children?: Snippet;
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
    onDropdownOpenChange?: (open: boolean) => void;
    onContextMenuOpenChange?: (open: boolean) => void;
    dir?: "ltr" | "rtl";
  }

  let {
    children,
    contextMenuOpen = $bindable(false),
    dropdownOpen = $bindable(false),
    onDropdownOpenChange,
    onContextMenuOpenChange,
    dir = "ltr",
  }: Props = $props();

  let dropdownOrContextMenu = $state({
    triggerElement: null,
  });

  setContext(dropdownOrContextMenuContextKey, dropdownOrContextMenu);
</script>

<Dropdown.Root open={dropdownOpen} onOpenChange={onDropdownOpenChange} {dir}>
  <DropdownMenuContext>
    {@render children?.()}
  </DropdownMenuContext>
</Dropdown.Root>

<ContextMenu.Root open={contextMenuOpen} onOpenChange={onContextMenuOpenChange} {dir}>
  <ContextMenuContext
    triggerDropdown={() => {
      dropdownOpen = !dropdownOpen;
    }}
  >
    {@render children?.()}
  </ContextMenuContext>
</ContextMenu.Root>
