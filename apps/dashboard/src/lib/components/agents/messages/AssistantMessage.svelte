<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import { untrack } from "svelte";
  import {
    setAttachmentContext,
    setCitationContext,
    setPreviewConversationContext,
  } from "$lib/components/agents/mdx";
  import {
    type ConversationMessageMeta,
    getSendRevealDelayMs,
    messageAttachmentViews,
  } from "$lib/components/agents/model";
  import { ProgressUpdate, TaskOutcomeCard, Text } from "$lib/components/agents/parts";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { useWorkingLine } from "$lib/hooks/useWorkingLine.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import AssistantMessageActions from "./AssistantMessageActions.svelte";
  import AssistantMessageChain from "./AssistantMessageChain.svelte";
  import { canRegenerateMessage } from "./canRegenerate";
  import { toTaskOutcome } from "./executeParts";
  import MessageAttachments from "./MessageAttachments.svelte";
  import { referencedAttachmentIds } from "./messageAttachmentReferences";
  import { getMessageCitations } from "./messageCitations";
  import {
    dropDanglingChainSegment,
    getAssistantMessageSegments,
    withPendingChainSegment,
  } from "./messageSegments";

  interface Props {
    core: ConversationCore;
    message: AgentUIMessage;
    renderedFrom: "chat" | "zero";
    meta?: ConversationMessageMeta;
    continuesBelow?: boolean;
  }

  const { core, message, renderedFrom = "zero", meta, continuesBelow = false }: Props = $props();

  const chat = $derived(core.session.chat);
  const messages = $derived(core.uiMessages);
  const isLastMessage = $derived(message.id === core.tail.lastRenderedMessage?.id);
  const turnSettled = $derived(core.turnSettled);
  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);
  const canRegenerate = $derived(
    canRegenerateMessage({
      message,
      lastAssistantMessageId: core.tail.lastAssistantMessageId,
      turnSettled,
      latestTurnCompacted: core.latestTurnCompacted,
    }),
  );

  const workingLine = useWorkingLine(() => ({
    messageId: message.id,
    createdAt: meta?.createdAt,
  }));

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);

  const revealDelayMs = untrack(() => getSendRevealDelayMs(message.id));

  let revealPending = $state(revealDelayMs !== undefined && revealDelayMs > 0);

  $effect(() => {
    if (!revealPending) return;

    const timer = setTimeout(() => (revealPending = false), revealDelayMs);

    return () => clearTimeout(timer);
  });

  const citations = $derived(getMessageCitations(message.parts));
  const attachments = $derived(meta?.attachments ?? []);
  const attachmentViews = $derived(
    attachments.length === 0
      ? []
      : messageAttachmentViews({
          attachments,
          pending: [],
          exclude: referencedAttachmentIds(message.parts),
        }),
  );

  setCitationContext(() => citations);
  setAttachmentContext(() => attachments);
  setPreviewConversationContext(() => conversationId);

  const segments = $derived(getAssistantMessageSegments(message.parts));
  const hasRenderedContent = $derived(
    segments.some((segment) => segment.type !== "chain" || segment.parts.length > 0),
  );
  const revealHeld = $derived(revealPending && !hasRenderedContent);
  const turnActive = $derived(isLastMessage && !turnSettled);
  const chainsActive = $derived(turnActive && !core.isCompactionPending);

  let latchedStartedAt = $state(untrack(() => message.metadata?.timing?.startedAt));

  $effect(() => {
    const startedAt = message.metadata?.timing?.startedAt;

    if (startedAt !== undefined) latchedStartedAt = startedAt;
  });

  const visibleSegments = $derived(
    chainsActive
      ? withPendingChainSegment(segments, latchedStartedAt)
      : dropDanglingChainSegment(segments),
  );

  const chainOrdinalByKey = $derived(
    new Map(
      visibleSegments
        .filter((segment) => segment.type === "chain")
        .map((segment, chainIndex) => [segment.key, chainIndex] as const),
    ),
  );
</script>

<div
  bind:this={rowElement}
  class="group flex w-full flex-col transition-opacity duration-150 ease-out motion-reduce:transition-none"
  class:opacity-0={revealHeld}
>
  {#each visibleSegments as segment (segment.key)}
    {#if segment.type === "chain"}
      <AssistantMessageChain
        {segment}
        timing={message.metadata?.timing}
        turnActive={chainsActive}
        line={workingLine.lineFor(chainOrdinalByKey.get(segment.key) ?? 0)}
        {conversationId}
      />
    {:else if segment.type === "error"}
      {#if !(turnActive && segment.part.data.phase === "failed")}
        <AgentErrorCard
          data={segment.part.data}
          onRetry={canRegenerate
            ? () => core.turnRewrite.retryReply(message.id, segment.part.data)
            : undefined}
        />
      {/if}
    {:else if segment.type === "update"}
      <ProgressUpdate part={segment.part} {chat} {renderedFrom} />
    {:else if segment.type === "outcome"}
      <TaskOutcomeCard outcome={toTaskOutcome(segment.part)} />
    {:else}
      <Text
        part={segment.part}
        partIndex={segment.partIndex}
        {chat}
        {isLastMessage}
        {renderedFrom}
        {messages}
      />
    {/if}
  {/each}

  {#if attachmentViews.length > 0}
    <MessageAttachments views={attachmentViews} align="start" class="mt-2" />
  {/if}

  {#if conversationId !== undefined && meta !== undefined && !turnActive && !continuesBelow}
    <AgentMessageReactions
      reactions={meta.reactions}
      messageId={message.id}
      {conversationId}
      enabled={reactionsEnabled}
      live={interactive.ready}
      class="-ml-0.5 mt-2 max-w-[60%]"
    />
  {/if}

  {#if !continuesBelow}
    <AssistantMessageActions {core} {message} {meta} interactive={interactive.ready} />
  {/if}
</div>
