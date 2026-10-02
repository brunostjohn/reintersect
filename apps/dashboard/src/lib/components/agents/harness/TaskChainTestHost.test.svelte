<script lang="ts">
  import type { ActivityNavigation, ConversationTask } from "$lib/components/agents/activity/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import HarnessChainStory from "./HarnessChainStory.svelte";

  interface Props {
    parts: ReadonlyArray<unknown>;
    tasks: ReadonlyArray<ConversationTask>;
    turnLive?: boolean;
    navigation?: ActivityNavigation;
  }

  const { parts, tasks, turnLive = true, navigation }: Props = $props();

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <HarnessChainStory {parts} active={turnLive} {tasks} {turnLive} {navigation} />
</Tooltip.Provider>
