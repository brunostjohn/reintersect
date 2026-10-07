<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { AllParts } from "$lib/components/agents/parts/types";
  import type { TurnView } from "$lib/components/agents/turns";
  import { canRetryMessage } from "$lib/components/agents/messages/canRegenerate";
  import {
    isProgressUpdatePart,
    isTaskOutcomePart,
    toTaskOutcome,
  } from "$lib/components/agents/messages/executeParts";
  import { isErrorPart } from "$lib/components/agents/messages/messageSegments";
  import AgentErrorSegment from "$lib/components/agents/parts/AgentErrorSegment.svelte";
  import ProgressUpdate from "$lib/components/agents/parts/ProgressUpdate.svelte";
  import TaskOutcomeCard from "$lib/components/agents/parts/TaskOutcomeCard.svelte";
  import { provideSegmentContexts, SEGMENT_ROW_CLASS } from "./segmentRow.svelte";

  interface Props {
    core: ConversationListCore;
    turn: TurnView;
    row: AgentSegmentEventRow;
  }

  const { core, turn, row }: Props = $props();

  const segment = $derived(row.assistantSegment);
  const part = $derived(segment.part as AllParts | null);
  const errorData = $derived(part !== null && isErrorPart(part) ? part.data : undefined);
  const retryError = $derived(errorData?.kind === undefined ? undefined : { kind: errorData.kind });
  const update = $derived(part !== null && isProgressUpdatePart(part) ? part : undefined);
  const outcome = $derived(
    part !== null && isTaskOutcomePart(part) ? toTaskOutcome(part) : undefined,
  );
  const heldError = $derived(turn.turnActive && errorData?.phase === "failed");
  const canRetry = $derived(
    canRetryMessage({
      messageId: turn.messageId,
      lastAssistantMessageId: core.turns.lastAssistantMessageId,
      isAwaitingUser: core.turns.isAwaitingUser,
      turnSettled: core.turnSettled,
      latestTurnCompacted: core.latestTurnCompacted,
    }),
  );

  provideSegmentContexts(() => ({ conversationId: core.conversationId, turn, segment }));
</script>

<div class={SEGMENT_ROW_CLASS}>
  {#if errorData !== undefined}
    {#if !heldError}
      <AgentErrorSegment
        data={errorData}
        conversationId={core.conversationId}
        assistantMessageId={turn.messageId}
        canWrite={core.canWrite}
        onRetry={canRetry && retryError !== undefined
          ? () => core.turnRewrite.retryReply(turn.messageId, retryError)
          : undefined}
      />
    {/if}
  {:else if update !== undefined}
    <ProgressUpdate part={update} {turn} />
  {:else if outcome !== undefined}
    <TaskOutcomeCard {outcome} />
  {/if}
</div>
