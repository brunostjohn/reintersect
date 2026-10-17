<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabRow } from "./types.ts";
  import { cn } from "@reintersect/ui/utils";
  import { ActivityTab, SubagentTab } from "./activity";
  import { AppTab } from "./app";
  import { BrowserTab } from "./browser";
  import { ReviewTab } from "./review";
  import { CommandTerminalTab, TerminalTab } from "./terminal";
  import { panelIdFor, tabIdFor } from "./types.ts";

  interface Props {
    core: Pick<ConversationCore, "conversationId" | "canWrite">;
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
    {:else if tab.kind === "commandTerminal"}
      <CommandTerminalTab
        {core}
        {tab}
        {active}
        focusSignal={panel.focusSignal}
        claimFocus={() => panel.claimFocus(tab.id)}
      />
    {:else if tab.kind === "activity"}
      <ActivityTab
        {panel}
        conversationType={panel.conversationType}
        {active}
        focusSignal={panel.focusSignal}
        claimFocus={() => panel.claimFocus(tab.id)}
      />
    {:else if tab.kind === "review"}
      <ReviewTab
        conversationId={tab.conversationId ?? core.conversationId}
        conversationType={panel.conversationType}
        canWrite={core.canWrite}
        {active}
        focusSignal={panel.focusSignal}
        claimFocus={() => panel.claimFocus(tab.id)}
      />
    {:else if tab.kind === "browser"}
      <BrowserTab
        {tab}
        {panel}
        conversationId={core.conversationId}
        {active}
        onBusy={(busy) => panel.setTabBusy(tab.id, busy)}
      />
    {:else if tab.kind === "subagent"}
      <SubagentTab
        {tab}
        conversationId={core.conversationId}
        conversationType={panel.conversationType}
        {active}
        focusSignal={panel.focusSignal}
        claimFocus={() => panel.claimFocus(tab.id)}
      />
    {:else if tab.kind === "app"}
      <AppTab {active} />
    {/if}
  </div>
{/each}
