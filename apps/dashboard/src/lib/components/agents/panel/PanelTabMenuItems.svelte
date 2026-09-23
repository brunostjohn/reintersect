<script lang="ts">
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabRow } from "./types.ts";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import Pencil from "@lucide/svelte/icons/pencil";
  import SquareX from "@lucide/svelte/icons/square-x";
  import X from "@lucide/svelte/icons/x";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    panel: ConversationPanelState;
    tab: PanelTabRow;
    onRename: () => void;
  }

  const { panel, tab, onRename }: Props = $props();

  const hasOthers = $derived(panel.tabs.some(({ id }) => id !== tab.id));
</script>

<DropdownContextMenu.Item onSelect={onRename}>
  <Pencil class="mr-2 size-4" />
  <span>Rename</span>
</DropdownContextMenu.Item>
<DropdownContextMenu.Item
  disabled={!panel.canMove(tab.id, "left")}
  onSelect={() => panel.move(tab.id, "left")}
>
  <ArrowLeft class="mr-2 size-4" />
  <span>Move left</span>
</DropdownContextMenu.Item>
<DropdownContextMenu.Item
  disabled={!panel.canMove(tab.id, "right")}
  onSelect={() => panel.move(tab.id, "right")}
>
  <ArrowRight class="mr-2 size-4" />
  <span>Move right</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Separator />

<DropdownContextMenu.Item onSelect={() => panel.closeTab(tab.id)}>
  <X class="mr-2 size-4" />
  <span>Close</span>
</DropdownContextMenu.Item>
<DropdownContextMenu.Item disabled={!hasOthers} onSelect={() => panel.closeOthers(tab.id)}>
  <SquareX class="mr-2 size-4" />
  <span>Close others</span>
</DropdownContextMenu.Item>
