<script lang="ts">
  import type { ConversationCore } from "./conversationCore.svelte";
  import { ScrollButton } from "@reintersect/ui";
  import { fade } from "svelte/transition";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";

  const SCROLL_BUTTON_GAP_PX = 12;

  interface Props {
    core: ConversationCore;
    bottomInset: number;
    awayFromBottom: boolean;
    onScrollToEnd: () => void;
  }

  const { core, bottomInset, awayFromBottom, onScrollToEnd }: Props = $props();

  let errorCardHeight = $state(0);
  const errorCardOffset = $derived(core.transportError ? errorCardHeight : 0);
</script>

<div
  class="pointer-events-none absolute left-0 right-0 z-10 flex justify-center transition-transform duration-200 ease-out"
  style:bottom="{bottomInset + SCROLL_BUTTON_GAP_PX}px"
  style:transform="translateY(-{errorCardOffset}px)"
>
  <div class="pointer-events-auto">
    <ScrollButton
      {awayFromBottom}
      generating={core.generation.isGenerating}
      onclick={onScrollToEnd}
      class="bg-opacity-50 shadow-sm backdrop-blur-xl backdrop-saturate-150 border-opacity-75 dark:backdrop-brightness-50"
    />
  </div>
</div>

{#if core.transportError}
  <div
    bind:clientHeight={errorCardHeight}
    class="absolute left-0 right-0 z-10 px-3 md:px-5"
    style:bottom="{bottomInset}px"
    transition:fade={{ duration: 150 }}
  >
    <div class="bg-background/80 mx-auto max-w-3xl rounded-2xl backdrop-blur-xl">
      <AgentErrorCard
        data={core.transportError}
        onRetry={core.session.retryTransport}
        class="my-0"
      />
    </div>
  </div>
{/if}
