<script lang="ts">
  import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import CheckIcon from "@lucide/svelte/icons/check";
  import GitForkIcon from "@lucide/svelte/icons/git-fork";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, MessageKit, Tooltip, useIsPhone } from "@reintersect/ui";
  import { getAgentTurnTextSegmentsQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { Duration, Effect, Option } from "effect";
  import { useCopyConversation } from "$lib/components/agents/hooks";
  import { joinTurnText, loadedTurnText } from "$lib/components/agents/model";
  import { useZero } from "$lib/components/zero";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";
  import AddReactionAction from "./AddReactionAction.svelte";
  import { canRegenerateMessage } from "./canRegenerate";
  import MessageCopyButton from "./MessageCopyButton.svelte";
  import MessageFeedbackActions from "./MessageFeedbackActions.svelte";

  const COPY_COMPLETE_TIMEOUT = Duration.seconds(3);
  const COPY_LOCAL_TIMEOUT = Duration.millis(250);

  interface Props {
    core: ConversationListCore;
    turn: TurnView;
    message: AssistantMessageRow | undefined;
    summary: TranscriptSummary | undefined;
    revealed?: boolean;
    interactive?: boolean;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  const {
    core,
    turn,
    message,
    summary,
    revealed = false,
    interactive = false,
    controller,
  }: Props = $props();

  const feedbackApi = $derived(core.feedbackApi);
  const onRegenerate = $derived(core.turnRewrite.regenerate);
  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);

  let reactionPickerOpen = $state(false);
  let feedbackReasonOpen = $state(false);

  const z = useZero();
  const isPhone = useIsPhone();
  const copyIntent = usePrefetchIntent();
  const copyState = useCopyConversation(() => conversationId);

  const textSegmentsQuery = $derived(
    conversationId === undefined
      ? undefined
      : getAgentTurnTextSegmentsQuery({ conversationId, messageId: turn.messageId }),
  );

  usePrefetch(() => ({
    queries: copyIntent.active ? textSegmentsQuery : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const addReactionConversationId = $derived.by(() => {
    if (!reactionsEnabled || conversationId === undefined) return undefined;
    if (message === undefined || (message.reactions?.length ?? 0) > 0) return undefined;
    if (isPhone.current) return undefined;

    return conversationId;
  });

  const isPlaceholder = $derived(
    summary === undefined ||
      summary.partCount === 0 ||
      (summary.partCount === 1 && summary.lastSegment?.kind === "chain"),
  );
  const isAwaitingUser = $derived((summary?.pendingClientTools.length ?? 0) > 0);
  const hidden = $derived(isPlaceholder || isAwaitingUser || !turn.settled);
  const canFork = $derived(
    core.capabilities.copy &&
      conversationId !== undefined &&
      !hidden &&
      message?.completedAt != null,
  );
  const canRegenerate = $derived(
    canRegenerateMessage({
      messageId: turn.messageId,
      lastAssistantMessageId: core.turns.lastAssistantMessageId,
      isAwaitingUser,
      turnSettled: core.turnSettled,
      latestTurnCompacted: core.latestTurnCompacted,
      capabilities: core.capabilities,
    }),
  );

  const copyText = () => {
    const loaded = loadedTurnText(controller?.loadedRows ?? [], turn.messageId);

    if (Option.isSome(loaded)) return loaded.value;

    const zero = z.current;
    const query = textSegmentsQuery;

    if (zero === null || query === undefined) return "";

    return Effect.tryPromise(() => zero.run(query, { type: "complete" })).pipe(
      Effect.timeout(COPY_COMPLETE_TIMEOUT),
      Effect.catchTag("TimeoutException", () =>
        Effect.tryPromise(() => zero.run(query)).pipe(Effect.timeout(COPY_LOCAL_TIMEOUT)),
      ),
      Effect.map(joinTurnText),
      Effect.runPromise,
    );
  };
</script>

<MessageKit.Actions
  {...testIdProps("assistantMessageActions")}
  {@attach copyIntent.attach}
  inert={hidden || undefined}
  class={cn(
    "-ms-2.5 mt-4 flex gap-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100",
    (revealed || copyState.isPending || reactionPickerOpen || feedbackReasonOpen || (turn.isLatest && turn.settled)) &&
      "opacity-100",
    hidden && "pointer-events-none opacity-0 group-hover:opacity-0 [@media(hover:none)]:opacity-0",
  )}
>
  <MessageCopyButton
    text={copyText}
    label={m.agents_activity_message_copy_reply()}
    tooltipEnabled={interactive}
  />

  {#if canFork}
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="h-8 w-8"
            aria-label={copyState.isSuccess ? m.agents_fork_created() : m.agents_fork_from_here()}
            aria-busy={(copyState.isPending && !copyState.isSuccess) || undefined}
            disabled={copyState.isPending}
            onclick={() => void copyState.fork(turn.messageId)}
          >
            {#if copyState.isSuccess}
              <CheckIcon class="h-4 w-4 text-green-600 dark:text-green-400" />
            {:else if copyState.isPending}
              <LoaderCircleIcon class="h-4 w-4 animate-spin" />
            {:else}
              <GitForkIcon class="h-4 w-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      {#if interactive}
        <Tooltip.Content>
          <p>{m.agents_fork_from_here()}</p>
        </Tooltip.Content>
      {/if}
    </Tooltip.Root>
  {/if}

  {#if feedbackApi !== undefined}
    <MessageFeedbackActions
      assistantMessageId={turn.messageId}
      feedback={message?.feedback?.[0]}
      api={feedbackApi}
      {interactive}
      bind:open={feedbackReasonOpen}
    />
  {/if}

  {#if addReactionConversationId !== undefined}
    <AddReactionAction
      conversationId={addReactionConversationId}
      messageId={turn.messageId}
      {interactive}
      bind:open={reactionPickerOpen}
    />
  {/if}
  {#if canRegenerate}
    <MessageKit.Action delayDuration={700} tooltipEnabled={interactive}>
      {#snippet tooltip()}
        <p>{m.agents_activity_message_regenerate()}</p>
      {/snippet}
      <Button
        variant="ghost"
        size="icon"
        class="h-8 w-8"
        aria-label={m.agents_activity_message_regenerate()}
        onclick={() => onRegenerate(turn.messageId)}
      >
        <RefreshCwIcon class="h-4 w-4" />
      </Button>
    </MessageKit.Action>
  {/if}
</MessageKit.Actions>
