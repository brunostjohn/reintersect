<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { Attachment } from "svelte/attachments";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import { untrack } from "svelte";
  import { type ConversationMessageMeta, getSendRevealDelayMs } from "$lib/components/agents/model";
  import { ProgressUpdate, TaskOutcomeCard, Text } from "$lib/components/agents/parts";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { useWorkingLine } from "$lib/hooks/useWorkingLine.svelte";
  import AgentMessageReactions from "./AgentMessageReactions.svelte";
  import AssistantMessageActions from "./AssistantMessageActions.svelte";
  import AssistantMessageChain from "./AssistantMessageChain.svelte";
  import { toTaskOutcome } from "./executeParts";
  import { dropDanglingChainSegment, getAssistantMessageSegments } from "./messageSegments";

  interface Props {
    core: ConversationCore;
    message: AgentUIMessage;
    renderedFrom: "chat" | "zero";
    meta?: ConversationMessageMeta;
  }

  const { core, message, renderedFrom = "zero", meta }: Props = $props();

  const chat = $derived(core.session.chat);
  const messages = $derived(core.uiMessages);
  const isLastMessage = $derived(message.id === core.tail.lastRenderedMessage?.id);
  const turnSettled = $derived(core.turnSettled);
  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);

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
  const chainOrdinalByKey = $derived(
    new Map(
      visibleSegments
        .filter((segment) => segment.type === "chain")
        .map((segment, chainIndex) => [segment.key, chainIndex] as const),
    ),
  );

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
        line={workingLine.lineFor(chainOrdinalByKey.get(segment.key) ?? 0)}
        interactive={interactive.ready}
      />
    {:else if segment.type === "error"}
      <AgentErrorCard data={segment.part.data} onRetry={() => chat.regenerate()} />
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

  <AssistantMessageActions {core} {message} {meta} interactive={interactive.ready} />
</div>
