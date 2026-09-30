<script lang="ts">
  import type { ConversationCore } from "./conversationCore.svelte";
  import { ScrollButton } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { analytics } from "$lib/analytics";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";

  const SCROLL_BUTTON_GAP_PX = 12;

  interface Props {
    core: ConversationCore;
    bottomInset: number;
    awayFromBottom: boolean;
    onScrollToEnd: () => void;
  }

  const { core, bottomInset, awayFromBottom, onScrollToEnd }: Props = $props();

  const startup = useAppStartup();

  let errorCardHeight = $state(0);
  const transportError = $derived(core.transportError);
  const errorCardOffset = $derived(transportError ? errorCardHeight : 0);
  const retryable = $derived(
    transportError !== undefined &&
      transportError.reason !== "send_rejected" &&
      core.transportRetryable,
  );

  $effect(() => {
    const shown = transportError;

    if (startup?.pending || shown === undefined) return;
    if (shown.reason === "simulated" || shown.reason === "send_rejected") return;

    analytics.capture("agent_transport_error_shown", {
      conversation_id: untrack(() => core.conversationId),
      reason: shown.reason,
    });
  });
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

{#if transportError}
  <div
    bind:clientHeight={errorCardHeight}
    class="absolute left-0 right-0 z-10 px-3 md:px-5"
    style:bottom="{bottomInset}px"
    transition:fade={{ duration: 150 }}
  >
    <div class="bg-background/80 mx-auto max-w-3xl rounded-2xl backdrop-blur-xl">
      <AgentErrorCard
        data={transportError.data}
        onRetry={retryable ? core.session.retryTransport : undefined}
        onDismiss={retryable ? undefined : core.session.dismissTransportError}
        class="my-0"
      />
    </div>
  </div>
{/if}
