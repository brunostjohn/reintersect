<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentEventRow, AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import { cn } from "@reintersect/ui/utils";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import {
    turnBetweenSteps,
    turnPartOpen,
    turnWaitingHolders,
  } from "$lib/components/agents/activity/turnWaiting";
  import AgentMessageReactions from "$lib/components/agents/messages/AgentMessageReactions.svelte";
  import AssistantMessageActions from "$lib/components/agents/messages/AssistantMessageActions.svelte";
  import MessageAttachments from "$lib/components/agents/messages/MessageAttachments.svelte";
  import { assistantTranscriptSummary, messageAttachmentViews } from "$lib/components/agents/model";
  import { useRowInteractive } from "$lib/hooks";
  import TurnWaitingStatus from "./TurnWaitingStatus.svelte";

  const WAITING_REVEAL_DELAY_MS = 3000;
  const STEP_GAP_REVEAL_DELAY_MS = 15_000;

  interface Props {
    core: ConversationListCore;
    turn: TurnView;
    row: AgentSegmentEventRow;
    compact?: boolean;
    actions?: boolean;
    continuesBelow?: boolean;
    revealed?: boolean;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  const {
    core,
    turn,
    row,
    compact = false,
    actions = true,
    continuesBelow = false,
    revealed = false,
    controller,
  }: Props = $props();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const conversationActivity = useConversationActivity();

  const conversationId = $derived(core.conversationId);
  const message = $derived(turn.message ?? row.assistantSegment.assistantMessage ?? undefined);
  const summary = $derived(turn.summary ?? assistantTranscriptSummary(message));
  const attachments = $derived(message?.attachments ?? []);
  const attachmentViews = $derived(
    attachments.length === 0
      ? []
      : messageAttachmentViews({
          attachments,
          pending: [],
          exclude: new Set([...turn.inlineAttachmentIds, ...(summary?.inlineAttachmentIds ?? [])]),
        }),
  );
  const reactionsShown = $derived(turn.settled && !continuesBelow && message !== undefined);
  const actionsShown = $derived(actions && !continuesBelow);

  const waitingHolders = $derived(
    turnWaitingHolders({
      turnLive: turn.turnActive && core.turnPhase === "working",
      partOpen: (holders) => turnPartOpen({ turn, tailRows: core.turns.tailRows }, holders),
      tasks: conversationActivity?.tasks ?? [],
    }),
  );
  const holding = $derived(waitingHolders.length > 0);
  const betweenSteps = $derived(
    holding && turnBetweenSteps({ turn, tailRows: core.turns.tailRows }),
  );
  const canStop = $derived(core.canWrite && core.generation !== undefined);
  let waitingRevealed = $state(false);

  $effect(() => {
    if (!holding) return;

    const delay = betweenSteps ? STEP_GAP_REVEAL_DELAY_MS : WAITING_REVEAL_DELAY_MS;
    const timer = setTimeout(() => (waitingRevealed = true), delay);

    return () => {
      clearTimeout(timer);
      waitingRevealed = false;
    };
  });

  const stopTurn = () => void core.generation?.stop();
</script>

<div
  bind:this={rowElement}
  class={cn(
    "group mx-auto flex w-full max-w-3xl flex-col items-start px-0 md:px-[var(--agent-row-inset,1.5rem)]",
    compact || continuesBelow || !actions ? "pb-2" : "pb-12",
  )}
>
  {#if attachmentViews.length > 0}
    <MessageAttachments views={attachmentViews} align="start" class="mt-2" />
  {/if}

  {#if reactionsShown && conversationId !== undefined}
    <AgentMessageReactions
      reactions={message?.reactions}
      messageId={turn.messageId}
      {conversationId}
      enabled={core.reactionsEnabled}
      live={interactive.ready}
      class="-ms-0.5 mt-2 max-w-[60%]"
    />
  {/if}

  {#if waitingRevealed && holding}
    <div class={cn("w-full", actionsShown ? "relative h-0" : "mt-2")}>
      <TurnWaitingStatus
        holders={waitingHolders}
        onStop={canStop ? stopTurn : undefined}
        class={actionsShown ? "absolute inset-x-0 top-4 z-10" : undefined}
      />
    </div>
  {/if}

  {#if actionsShown}
    <AssistantMessageActions
      {core}
      {turn}
      {message}
      {summary}
      {revealed}
      interactive={interactive.ready}
      {controller}
    />
  {/if}
</div>
