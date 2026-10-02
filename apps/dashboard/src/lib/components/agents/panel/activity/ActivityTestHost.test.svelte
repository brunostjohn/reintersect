<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ActivityPanel, ActivityTabPanel, ActivityTransports } from "./types.ts";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { FIXTURE_CONVERSATION_ID } from "$lib/components/agents/activity/taskFixtures";
  import ActivityTab from "./ActivityTab.svelte";
  import { ActivityNavigator, provideActivityNavigator } from "./activityNavigator";
  import SubagentTab from "./SubagentTab.svelte";

  interface Props {
    surface: "activity" | "subagent";
    panel: ActivityPanel & ActivityTabPanel;
    transports: ActivityTransports;
    conversationType?: ConversationType;
    targetId?: string | null;
    active?: boolean;
    turnLive?: boolean;
    focusSignal?: number;
    claimFocus?: () => boolean;
  }

  const {
    surface,
    panel,
    transports,
    conversationType = "claudeCode",
    targetId = null,
    active = true,
    turnLive = true,
    focusSignal = 0,
    claimFocus = () => false,
  }: Props = $props();

  setIsPhoneContext();

  const activity = provideConversationActivity(() => ({
    conversationId: FIXTURE_CONVERSATION_ID,
    turnLive,
  }));

  provideActivityNavigator(
    untrack(
      () =>
        new ActivityNavigator({
          panel,
          task: (taskId) => activity.byId(taskId),
          enabled: () => true,
        }),
    ),
  );
</script>

<Tooltip.Provider>
  {#if surface === "activity"}
    <ActivityTab {panel} {conversationType} {active} {transports} {focusSignal} {claimFocus} />
  {:else}
    <SubagentTab
      tab={{ title: "Subagent from the tab row", targetId }}
      conversationId={FIXTURE_CONVERSATION_ID}
      {conversationType}
      {active}
      {transports}
      {focusSignal}
      {claimFocus}
    />
  {/if}
</Tooltip.Provider>
