<script lang="ts">
  import type { SidebarSectionKey } from "$lib/preferences/types";
  import type { SidebarSectionDnd } from "./sectionDnd.svelte";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    dnd: SidebarSectionDnd;
    sectionKey: SidebarSectionKey;
  }

  const { dnd, sectionKey }: Props = $props();
</script>

<DropdownContextMenu.Item
  disabled={!dnd.canMove(sectionKey, "up")}
  onSelect={() => dnd.move(sectionKey, "up", "menu")}
>
  <ArrowUp class="mr-2 size-4" />
  <span>{m.sidebar_sections_move_up()}</span>
</DropdownContextMenu.Item>
<DropdownContextMenu.Item
  disabled={!dnd.canMove(sectionKey, "down")}
  onSelect={() => dnd.move(sectionKey, "down", "menu")}
>
  <ArrowDown class="mr-2 size-4" />
  <span>{m.sidebar_sections_move_down()}</span>
</DropdownContextMenu.Item>
