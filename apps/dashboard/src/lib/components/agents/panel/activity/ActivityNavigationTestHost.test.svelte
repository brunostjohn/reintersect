<script lang="ts">
  import type { AgentActivitySource } from "$lib/analytics/types";
  import type { ChainPart } from "$lib/components/agents/parts/types";
  import type { ActivityPanel } from "./types.ts";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { FIXTURE_CONVERSATION_ID } from "$lib/components/agents/activity/taskFixtures";
  import ChainSegmentItems from "$lib/components/agents/rows/ChainSegmentItems.svelte";
  import ActivitySourceScope from "./ActivitySourceScope.test.svelte";
  import { ActivityNavigator, provideActivityNavigator } from "./activityNavigator";

  interface Props {
    parts: ReadonlyArray<ChainPart>;
    panel: ActivityPanel;
    enabled?: boolean;
    source?: AgentActivitySource;
  }

  const { parts, panel, enabled = true, source }: Props = $props();

  setIsPhoneContext();

  const activity = provideConversationActivity(() => ({
    conversationId: FIXTURE_CONVERSATION_ID,
    turnLive: true,
  }));

  provideActivityNavigator(
    untrack(
      () =>
        new ActivityNavigator({
          panel,
          task: (taskId) => activity.byId(taskId),
          enabled: () => enabled,
        }),
    ),
  );

  const nowMs = Date.now();

  const items = $derived(parts.map((part, partIndex) => ({ part, partIndex })));
</script>

{#snippet chain()}
  <ChainSegmentItems
    {items}
    chainActive
    open
    {nowMs}
    conversationId={FIXTURE_CONVERSATION_ID}
    harness={{ live: true }}
  />
{/snippet}

<Tooltip.Provider>
  {#if source}
    <ActivitySourceScope {source}>{@render chain()}</ActivitySourceScope>
  {:else}
    {@render chain()}
  {/if}
</Tooltip.Provider>
