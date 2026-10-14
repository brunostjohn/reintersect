<script lang="ts">
  import type { HeaderSlots } from "./types";
  import { useIsPhone } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import {
    AgentConversationNotFound,
    ConversationCore,
    ConversationMain,
    ConversationTopbar,
  } from "$lib/components/agents/conversation";
  import { provideConversationDisclosure } from "$lib/components/agents/disclosure";
  import { useConversationAttention } from "$lib/components/agents/hooks";
  import { setComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";
  import { ConversationPanelState } from "$lib/components/agents/panel";
  import {
    ActivityNavigator,
    provideActivityNavigator,
  } from "$lib/components/agents/panel/activity";
  import { PreviewNavigator, providePreviewNavigator } from "$lib/components/agents/panel/browser";
  import { provideReviewComments } from "$lib/components/agents/panel/review";
  import { provideStoredItemOutputs } from "$lib/components/agents/parts/itemDetail";
  import { useAgentHarnessesFlag } from "$lib/hooks";

  interface Props {
    conversationId: string;
    opened: boolean;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
  }

  const { conversationId, opened, autofocus, focusRequest, slots }: Props = $props();

  const isPhone = useIsPhone();
  const core = new ConversationCore({
    id: () => conversationId,
    resetToken: () => 0,
    onSessionReset: () => undefined,
    onScrollToEnd: () => undefined,
  });

  let reviewOpened = $state(false);

  useConversationAttention({
    conversation: () => core.convo.current,
    conversationId: () => core.conversationId,
    conversationReady: () => core.conversationConfirmed || core.conversationReady,
    lastRespondedAt: () => core.convo.current?.lastRespondedAt ?? undefined,
    opened: () => opened || reviewOpened,
  });

  setComposerSendContext(core.composerSend);
  provideConversationDisclosure(() => core.conversationId);
  provideStoredItemOutputs();

  const agentHarnesses = useAgentHarnessesFlag();
  const activityEnabled = $derived(
    core.capabilities.activity &&
      (agentHarnesses.flagValue || core.conversationType !== "reintersect"),
  );
  const conversationActivity = provideConversationActivity(() => ({
    conversationId: core.conversationId,
    turnLive: core.turnPhase === "working",
    enabled: activityEnabled,
  }));
  const panel = new ConversationPanelState({
    conversationId: () => core.conversationId,
    conversationType: () => core.conversationType,
    activityEnabled: () => activityEnabled,
    canWrite: () => core.canWrite,
    isPhone: () => isPhone.current,
    onReviewOpened: () => {
      reviewOpened = true;
    },
  });

  provideReviewComments({
    conversationId: () => core.conversationId,
    onReveal: () => panel.openReview(),
  });
  provideActivityNavigator(
    new ActivityNavigator({
      panel,
      task: (taskId) => conversationActivity.byId(taskId),
      enabled: () => activityEnabled,
    }),
  );
  providePreviewNavigator(
    new PreviewNavigator({
      panel,
      conversationId: () => core.conversationId,
      turns: core.turns,
      runTriggeredByMe: () => core.runTriggeredByMe,
      isPhone: () => isPhone.current,
    }),
  );

  let main = $state<ReturnType<typeof ConversationMain>>();

  $effect(() => {
    if (focusRequest > 0) main?.focusComposer();
  });
</script>

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="agent">
  {#if core.conversationMissing}
    <div class="flex flex-1 items-center justify-center overflow-y-auto px-4">
      <AgentConversationNotFound />
    </div>
  {:else}
    <ConversationTopbar
      {core}
      reserveToggleSpace={false}
      reason={slots.agentReason}
      actions={slots.actions}
      leading={slots.leading}
    />
    <ConversationMain bind:this={main} {core} composerAutofocus={untrack(() => autofocus)} />
  {/if}
</div>
