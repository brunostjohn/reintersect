<script lang="ts">
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelDragPreview, PanelTabRow } from "./types.ts";
  import { DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PanelTabMenuItems from "./PanelTabMenuItems.svelte";
  import PanelTabStrip from "./PanelTabStrip.svelte";
  import { PanelTabDnd } from "./panelTabDnd.svelte";

  interface Props {
    panel: ConversationPanelState;
    menuFor?: PanelTabRow;
    preview?: PanelDragPreview;
  }

  const { panel, menuFor, preview }: Props = $props();

  const core = { conversationId: "conversation-test", canWrite: true };
  const dnd = new PanelTabDnd({
    conversationId: () => core.conversationId,
    tabs: () => panel.tabs,
    enabled: () => true,
    onReorder: (intent) => panel.reorder(intent),
    preview: untrack(() => preview),
  });
</script>

<Tooltip.Provider>
  {#if menuFor}
    <DropdownContextMenu.Root dropdownOpen={true}>
      <DropdownContextMenu.Area>
        <span>{menuFor.title}</span>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content preventScroll={false}>
        <PanelTabMenuItems {panel} tab={menuFor} onRename={() => undefined} />
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  {:else}
    <PanelTabStrip {core} {panel} {dnd} />
  {/if}
</Tooltip.Provider>
