<script module lang="ts">
  import type { PanelTabRow } from "./types.ts";

  export { placeholder };
</script>

<script lang="ts">
  import type { PanelStoryState } from "./panelStoryFixtures";
  import { Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ConversationPanel from "./ConversationPanel.svelte";
  import { ConversationPanelState } from "./panelState.svelte";
  import { STORY_CONVERSATION_ID, setupPanelStory } from "./panelStoryFixtures";
  import { PanelTabDnd } from "./panelTabDnd.svelte";

  interface Props {
    state?: PanelStoryState;
    dragging?: boolean;
    canWrite?: boolean;
  }

  const { state = "populated", dragging = false, canWrite = true }: Props = $props();

  setupPanelStory(() => state);

  const core = {
    conversationId: STORY_CONVERSATION_ID,
    get canWrite() {
      return canWrite;
    },
  };
  const panel = new ConversationPanelState({
    conversationId: () => core.conversationId,
    conversationType: () => "claudeCode",
    activityEnabled: () => true,
    canWrite: () => core.canWrite,
  });
  panel.setOpen(true);

  const dnd = new PanelTabDnd({
    conversationId: () => core.conversationId,
    tabs: () => panel.tabs,
    enabled: () => true,
    onReorder: (intent) => panel.reorder(intent),
    preview: untrack(() => dragging)
      ? { draggedId: "tab-story-2", targetId: "tab-story-4", edge: "left" }
      : undefined,
  });
</script>

{#snippet placeholder(tab: PanelTabRow, active: boolean)}
  <div class="flex h-full items-center justify-center p-4">
    <p class="font-mono text-xs text-muted-foreground">
      {tab.title}{active ? " is active" : ""}
    </p>
  </div>
{/snippet}

<Tooltip.Provider>
  <div class="h-[480px] w-[420px] bg-background text-foreground">
    <ConversationPanel {core} {panel} {dnd} renderTab={placeholder} />
  </div>
</Tooltip.Provider>
