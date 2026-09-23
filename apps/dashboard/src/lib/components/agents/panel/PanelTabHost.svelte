<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabRow } from "./types.ts";
  import { cn } from "@reintersect/ui";
  import { TerminalTab } from "./terminal";
  import { panelIdFor, tabIdFor } from "./types.ts";

  interface Props {
    core: Pick<ConversationCore, "conversationId">;
    panel: ConversationPanelState;
    renderTab?: Snippet<[PanelTabRow, boolean]>;
  }

  const { core, panel, renderTab }: Props = $props();
</script>

{#each panel.tabs as tab (tab.id)}
  {@const selected = tab.id === panel.activeTabId}
  {@const active = panel.open && selected}
  <div
    role="tabpanel"
    id={panelIdFor(tab.id)}
    aria-labelledby={tabIdFor(tab.id)}
    aria-hidden={!selected}
    class={cn("absolute inset-0", !selected && "pointer-events-none invisible")}
  >
    {#if renderTab}
      {@render renderTab(tab, active)}
    {:else if tab.kind === "terminal"}
      <TerminalTab
        {core}
        {tab}
        {active}
        focusSignal={panel.focusSignal}
        onBusy={(busy) => panel.setTabBusy(tab.id, busy)}
      />
    {/if}
  </div>
{/each}
