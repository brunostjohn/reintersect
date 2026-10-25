<script lang="ts">
  import type { Snippet } from "svelte";
  import { DropdownContextMenu, IsTabletOrBelow } from "@reintersect/ui";
  import SidebarOpenInNewTabItem from "./SidebarOpenInNewTabItem.svelte";

  interface Props {
    href: string;
    children: Snippet;
  }

  const { href, children }: Props = $props();

  const tabletOrBelow = new IsTabletOrBelow();
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area shouldOpen={() => !tabletOrBelow.current}>
    {@render children()}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content onCloseAutoFocus={(event) => event.preventDefault()}>
    <SidebarOpenInNewTabItem {href} separated={false} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
