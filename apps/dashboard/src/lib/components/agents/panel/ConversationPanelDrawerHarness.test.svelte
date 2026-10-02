<script lang="ts">
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabRow } from "./types.ts";
  import { Tooltip } from "@reintersect/ui";
  import ConversationPanelDrawer from "./ConversationPanelDrawer.svelte";
  import { MENU_PANEL_TAB_KIND_LIST } from "./tabKinds.ts";

  interface Props {
    tabs: PanelTabRow[];
  }

  const { tabs }: Props = $props();

  const core = { conversationId: "conversation-test", canWrite: true };

  let open = $state(true);

  const panel = {
    get open() {
      return open;
    },
    set open(next: boolean) {
      open = next;
    },
    get tabs() {
      return tabs;
    },
    tabsState: "ready",
    get activeTabId() {
      return tabs[0]?.id;
    },
    menuKinds: MENU_PANEL_TAB_KIND_LIST,
    canAdd: () => true,
    focusSignal: 0,
    setOpen: (next: boolean) => {
      open = next;
    },
    retry: () => undefined,
    activate: () => undefined,
    requestFocus: () => undefined,
    isTabBusy: () => false,
  } as unknown as ConversationPanelState;
</script>

{#snippet probe(tab: PanelTabRow, active: boolean)}
  <div data-testid="probe-{tab.id}" data-active={active}>{tab.title}</div>
{/snippet}

<Tooltip.Provider>
  <button type="button" data-testid="toggle" onclick={() => (open = !open)}>toggle</button>
  <ConversationPanelDrawer {core} {panel} title="Conversation" renderTab={probe} />
</Tooltip.Provider>
