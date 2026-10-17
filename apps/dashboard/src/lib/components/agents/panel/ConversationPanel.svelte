<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabDnd } from "./panelTabDnd.svelte";
  import type { PanelTabRow } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import PanelEmptyState from "./PanelEmptyState.svelte";
  import PanelErrorState from "./PanelErrorState.svelte";
  import PanelTabHost from "./PanelTabHost.svelte";
  import PanelTabStrip from "./PanelTabStrip.svelte";

  interface Props {
    core: Pick<ConversationCore, "conversationId" | "canWrite">;
    panel: ConversationPanelState;
    renderTab?: Snippet<[PanelTabRow, boolean]>;
    dnd?: PanelTabDnd;
    clampWidth?: number;
  }

  const { core, panel, renderTab, dnd, clampWidth }: Props = $props();
</script>

<aside
  aria-label={m.agents_panel_label()}
  class={cn(
    "flex h-full min-w-0 flex-col border-l border-border/70 bg-background",
    !panel.open && "invisible transition-[visibility] duration-[180ms] motion-reduce:transition-none",
  )}
  style:width={clampWidth === undefined ? undefined : `${clampWidth}px`}
  data-pane-motion-host=""
>
  <PanelTabStrip {core} {panel} {dnd} />
  <div class="relative min-h-0 flex-1">
    {#if panel.tabsState === "error"}
      <PanelErrorState onRetry={panel.retry} />
    {:else if panel.tabsState === "ready" && panel.tabs.length === 0}
      <PanelEmptyState {core} {panel} />
    {/if}
    <PanelTabHost {core} {panel} {renderTab} />
  </div>
</aside>
