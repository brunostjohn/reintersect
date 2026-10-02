<script lang="ts">
  import type { PanelStoryState } from "./panelStoryFixtures";
  import { Button, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ConversationPanelDrawer from "./ConversationPanelDrawer.svelte";
  import { placeholder } from "./ConversationPanelPlayground.svelte";
  import { ConversationPanelState } from "./panelState.svelte";
  import { STORY_CONVERSATION_ID, setupPanelStory } from "./panelStoryFixtures";

  interface Props {
    state?: PanelStoryState;
    canWrite?: boolean;
    open?: boolean;
  }

  const { state = "populated", canWrite = true, open = true }: Props = $props();

  setIsPhoneContext();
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
    isPhone: () => true,
  });

  panel.setOpen(untrack(() => open));
</script>

<Tooltip.Provider>
  <div class="flex h-[844px] w-[390px] items-center justify-center bg-background text-foreground">
    <Button variant="outline" onclick={() => panel.setOpen(true)}>Open panel</Button>
    <ConversationPanelDrawer
      {core}
      {panel}
      title="Fix the flaky checkout test before the Friday release"
      renderTab={placeholder}
    />
  </div>
</Tooltip.Provider>
