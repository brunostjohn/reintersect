<script lang="ts">
  import type { PanelStoryState } from "./panelStoryFixtures";
  import { Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PanelTabStrip from "./PanelTabStrip.svelte";
  import { ConversationPanelState } from "./panelState.svelte";
  import { STORY_CONVERSATION_ID, setupPanelStory } from "./panelStoryFixtures";
  import { PanelTabDnd } from "./panelTabDnd.svelte";

  interface Props {
    state?: PanelStoryState;
    reorderable?: boolean;
    dragging?: boolean;
    busy?: boolean;
  }

  const {
    state = "populated",
    reorderable = true,
    dragging = false,
    busy = false,
  }: Props = $props();

  setupPanelStory(() => state);

  const core = { conversationId: STORY_CONVERSATION_ID, canWrite: true };
  const panel = new ConversationPanelState({
    conversationId: () => core.conversationId,
    conversationType: () => "claudeCode",
    activityEnabled: () => true,
    canWrite: () => core.canWrite,
  });

  if (untrack(() => busy)) panel.setTabBusy("tab-story-2", true);
  const dnd = new PanelTabDnd({
    conversationId: () => core.conversationId,
    tabs: () => panel.tabs,
    enabled: () => reorderable,
    onReorder: (intent) => panel.reorder(intent),
    preview: untrack(() => dragging)
      ? { draggedId: "tab-story-1", targetId: "tab-story-3", edge: "right" }
      : undefined,
  });
</script>

<Tooltip.Provider>
  <div class="w-[420px] bg-background text-foreground">
    <PanelTabStrip {core} {panel} {reorderable} {dnd} />
    {#if panel.tabsState === "error"}
      <p class="px-3 py-2 text-[13px] text-muted-foreground">Couldn't load the panel.</p>
    {:else if panel.tabsState === "ready" && panel.tabs.length === 0}
      <p class="px-3 py-2 text-[13px] text-muted-foreground">No tabs yet.</p>
    {/if}
  </div>
</Tooltip.Provider>
