<script lang="ts">
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import { ProgressiveBlur } from "@reintersect/ui";
  import { PromptInput } from "$lib/components/agents/composer";
  import {
    AgentConversationNotFound,
    AgentMessageList,
    ConversationBottomChrome,
    ConversationCore,
    ConversationOverlays,
  } from "$lib/components/agents/conversation";
  import { useConversationAttention } from "$lib/components/agents/hooks";
  import { setComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";
  import { NewConversationEmptyState } from "$lib/components/agents/newConversation";
  import { useTitle } from "$lib/hooks";

  const BOTTOM_THRESHOLD_PX = 50;

  interface Props {
    id?: string;
    resetToken?: number;
  }

  const { id, resetToken = 0 }: Props = $props();

  const core = new ConversationCore({
    id: () => id,
    resetToken: () => resetToken,
    onSessionReset: () => {
      listController = undefined;
      awayFromBottom = false;
    },
    onScrollToEnd: () => listController?.scrollToEnd(),
  });

  useTitle((ts) => {
    ts.title = core.conversationMissing
      ? "Not found - Reintersect"
      : `${core.convo.current?.title ?? "New Chat"} - Reintersect`;
  });

  useConversationAttention({
    conversation: () => core.convo.current,
    conversationId: () => core.conversationId,
    conversationReady: () => core.conversationConfirmed || core.conversationReady,
    lastRespondedAt: () => core.convo.current?.lastRespondedAt ?? undefined,
  });

  setComposerSendContext(core.composerSend);

  let containerRef = $state<HTMLDivElement | null>(null);
  let endSentinel = $state<HTMLDivElement | null>(null);
  let bottomInset = $state(176);
  let awayFromBottom = $state(false);
  let listController = $state.raw<ZeroVirtualListController<AgentEventRow>>();

  $effect(() => {
    const container = containerRef;
    const sentinel = endSentinel;
    if (container === null || sentinel === null) return;

    const tracked: { observer: IntersectionObserver | null } = { observer: null };
    const rebuild = new ResizeObserver(() => {
      const threshold = Math.max(BOTTOM_THRESHOLD_PX, container.clientHeight / 2);
      tracked.observer?.disconnect();
      tracked.observer = new IntersectionObserver(
        (entries) => {
          const entry = entries.at(-1);
          if (entry === undefined) return;

          awayFromBottom = !entry.isIntersecting;
        },
        { root: container, rootMargin: `0px 0px ${threshold}px 0px` },
      );
      tracked.observer.observe(sentinel);
    });
    rebuild.observe(container);

    return () => {
      rebuild.disconnect();
      tracked.observer?.disconnect();
    };
  });
</script>

<main class="bg-background flex h-full w-full flex-col relative">
  {#if core.conversationMissing}
    <div class="flex flex-1 items-center justify-center overflow-y-auto px-4">
      <AgentConversationNotFound />
    </div>
  {:else}
    <div class="relative flex-1 overflow-hidden">
      {#if core.conversationId === undefined && core.composerSend.pendingMessages.length === 0}
        <div
          bind:this={containerRef}
          class="relative flex h-full w-full flex-col overflow-y-auto overscroll-contain px-4 pt-12"
        >
          <div
            class="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end md:px-6"
            style:padding-bottom="{bottomInset + 32}px"
          >
            <NewConversationEmptyState {core} />
          </div>
          <div class="pointer-events-none sticky bottom-0 z-[9] -mx-4 h-0 shrink-0">
            <ProgressiveBlur position="bottom" height="{bottomInset + 32}px" />
          </div>
          <div bind:this={endSentinel} class="h-px shrink-0"></div>
        </div>
      {:else}
        <div
          bind:this={containerRef}
          role="log"
          class="relative flex h-full w-full flex-col overflow-y-auto overscroll-contain px-4 pt-20"
        >
          <AgentMessageList
            bind:controller={listController}
            {core}
            scroller={containerRef}
            endInset={bottomInset + 24}
          />
          {#if (listController?.total ?? 0) > 0}
            <div class="pointer-events-none sticky bottom-0 z-[9] -mx-4 h-0 shrink-0">
              <ProgressiveBlur position="bottom" height="{bottomInset + 32}px" />
            </div>
          {/if}
          <div bind:this={endSentinel} class="h-px shrink-0"></div>
        </div>
      {/if}

      <ConversationOverlays {core} />
    </div>

    <ConversationBottomChrome
      {core}
      {bottomInset}
      {awayFromBottom}
      onScrollToEnd={() => listController?.scrollToEnd()}
    />

    <PromptInput {core} bind:bottomInset />
  {/if}
</main>
