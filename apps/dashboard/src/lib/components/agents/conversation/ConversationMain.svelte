<script lang="ts">
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { ProgressiveBlur } from "@reintersect/ui";
  import { PromptInput } from "$lib/components/agents/composer";
  import { NewConversationEmptyState } from "$lib/components/agents/newConversation";
  import AgentMessageList from "./AgentMessageList.svelte";
  import ConversationBottomChrome from "./ConversationBottomChrome.svelte";
  import { provideConversationVideo } from "./provideConversationVideo.svelte";

  const BOTTOM_THRESHOLD_PX = 50;
  const BLUR_END_TOLERANCE_PX = 16;

  interface Props {
    core: ConversationCore;
    listController?: ZeroVirtualListController<AgentEventRow>;
    awayFromBottom?: boolean;
    composerAutofocus?: boolean;
  }

  let {
    core,
    listController = $bindable(),
    awayFromBottom = $bindable(false),
    composerAutofocus,
  }: Props = $props();

  provideConversationVideo();

  let containerRef = $state<HTMLDivElement | null>(null);
  let endSentinel = $state<HTMLDivElement | null>(null);
  let bottomInset = $state(176);
  let contentUnderBlur = $state(false);
  let prompt = $state<ReturnType<typeof PromptInput>>();

  export const focusComposer = () => prompt?.focus();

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
        // i18n-ignore: IntersectionObserver root margin
        { root: container, rootMargin: `0px 0px ${threshold}px 0px` },
      );
      tracked.observer.observe(sentinel);
    });
    rebuild.observe(container);

    const underBlur = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry === undefined) return;

        contentUnderBlur = !entry.isIntersecting;
      },
      // i18n-ignore: IntersectionObserver root margin
      { root: container, rootMargin: `0px 0px ${BLUR_END_TOLERANCE_PX}px 0px` },
    );
    underBlur.observe(sentinel);

    return () => {
      rebuild.disconnect();
      tracked.observer?.disconnect();
      underBlur.disconnect();
    };
  });
</script>

<div class="relative flex min-h-0 flex-1 flex-col">
  <div class="relative flex-1 overflow-hidden">
    {#if core.conversationId === undefined && core.composerSend.pendingMessages.length === 0}
      <div
        bind:this={containerRef}
        class="relative flex h-full w-full flex-col overflow-y-auto overscroll-contain px-4 pt-4"
      >
        <div
          class="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end md:px-6"
          style:padding-bottom="{bottomInset + 32}px"
        >
          <NewConversationEmptyState {core} />
        </div>
        <div class="pointer-events-none sticky bottom-0 z-[9] -mx-4 h-0 shrink-0">
          {#if contentUnderBlur}
            <ProgressiveBlur
              position="bottom"
              height="{bottomInset + 32}px"
              blurLevels={[1, 4, 16, 64]}
            />
          {/if}
        </div>
        <div bind:this={endSentinel} class="h-px shrink-0"></div>
      </div>
    {:else}
      <div
        bind:this={containerRef}
        role="log"
        class="relative flex h-full w-full flex-col overflow-y-auto overscroll-contain px-4 pt-4 lg:pt-8"
      >
        <AgentMessageList
          bind:controller={listController}
          {core}
          scroller={containerRef}
          endInset={bottomInset + 24}
        />
        {#if (listController?.total ?? 0) > 0}
          <div class="pointer-events-none sticky bottom-0 z-[9] -mx-4 h-0 shrink-0">
            {#if contentUnderBlur}
              <ProgressiveBlur
                position="bottom"
                height="{bottomInset + 32}px"
                blurLevels={[1, 4, 16, 64]}
              />
            {/if}
          </div>
        {/if}
        <div bind:this={endSentinel} class="h-px shrink-0"></div>
      </div>
    {/if}
  </div>

  <ConversationBottomChrome
    {core}
    {bottomInset}
    {awayFromBottom}
    onScrollToEnd={() => listController?.scrollToEnd()}
  />

  <PromptInput bind:this={prompt} {core} bind:bottomInset autofocus={composerAutofocus} />
</div>
