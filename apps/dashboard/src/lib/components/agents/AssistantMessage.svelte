<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { Attachment } from "svelte/attachments";
  import type { ConversationMessageMeta } from "./eventsToChatMessages";
  import type { MessageFeedbackApi } from "./useMessageFeedback.svelte";
  import { untrack } from "svelte";
  import {
    dropDanglingChainSegment,
    getAssistantMessageSegments,
  } from "$lib/components/agents/messageSegments";
  import { Text } from "$lib/components/agents/parts";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import { getSendRevealDelayMs } from "$lib/components/agents/sendReveal";
  import { useRowInteractive } from "$lib/hooks";
  import { useWorkingLine } from "$lib/hooks/useWorkingLine.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import AssistantMessageActions from "./AssistantMessageActions.svelte";
  import AssistantMessageChain from "./AssistantMessageChain.svelte";

  interface Props {
    message: AgentUIMessage;
    chat: Chat<AgentUIMessage>;
    isLastMessage?: boolean;
    renderedFrom: "chat" | "zero";
    messages: AgentUIMessage[];
    meta?: ConversationMessageMeta;
    isLastAssistantMessage?: boolean;
    turnSettled?: boolean;
    feedbackApi: MessageFeedbackApi;
    onRegenerate: (assistantMessageId: string) => void;
    conversationId?: string;
    reactionsEnabled?: boolean;
  }

  const {
    message,
    chat,
    isLastMessage = false,
    renderedFrom = "zero",
    messages,
    meta,
    isLastAssistantMessage = false,
    turnSettled = false,
    feedbackApi,
    onRegenerate,
    conversationId,
    reactionsEnabled = false,
  }: Props = $props();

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

  const segments = $derived(getAssistantMessageSegments(message.parts));
  const hasVisibleText = $derived(segments.some((segment) => segment.type === "text"));
  const hasRenderedContent = $derived(
    segments.some((segment) => segment.type !== "chain" || segment.parts.length > 0),
  );
  const revealHeld = $derived(revealPending && !hasRenderedContent);
  const live = $derived(
    renderedFrom === "chat" &&
      isLastMessage &&
      (chat.status === "submitted" || chat.status === "streaming"),
  );
  const turnActive = $derived(isLastMessage && !turnSettled);
  const shouldPinHeight = $derived(live && !hasVisibleText);

  const visibleSegments = $derived(turnActive ? segments : dropDanglingChainSegment(segments));

  const growOnlyHeight: Attachment<HTMLElement> = (node) => {
    const observer = new ResizeObserver(() => {
      const height = node.offsetHeight;
      const current = Number.parseFloat(node.style.minHeight) || 0;

      if (height > current) {
        node.style.minHeight = `${height}px`;
      }
    });

    observer.observe(node);

    return () => {
      observer.disconnect();
      node.style.minHeight = "";
    };
  };
</script>

<div
  bind:this={rowElement}
  class="group flex w-full flex-col transition-opacity duration-150 ease-out motion-reduce:transition-none"
  class:opacity-0={revealHeld}
  {@attach shouldPinHeight ? growOnlyHeight : undefined}
>
  {#each visibleSegments as segment, segmentIndex (segment.key)}
    {#if segment.type === "chain"}
      <AssistantMessageChain
        {segment}
        timing={message.metadata?.timing}
        isTrailingSegment={segmentIndex === visibleSegments.length - 1}
        {turnActive}
        line={workingLine.line}
        interactive={interactive.ready}
      />
    {:else if segment.type === "error"}
      <AgentErrorCard data={segment.part.data} onRetry={() => chat.regenerate()} />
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

  {#if conversationId !== undefined && meta !== undefined && !turnActive}
    <AgentMessageReactions
      reactions={meta.reactions}
      messageId={message.id}
      {conversationId}
      enabled={reactionsEnabled}
      live={interactive.ready}
      class="-ml-0.5 mt-2 max-w-[60%]"
    />
  {/if}

  <AssistantMessageActions
    {message}
    {chat}
    {isLastMessage}
    {meta}
    {isLastAssistantMessage}
    {turnSettled}
    {feedbackApi}
    {onRegenerate}
    interactive={interactive.ready}
    {conversationId}
    {reactionsEnabled}
  />
</div>
