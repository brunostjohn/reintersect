<script lang="ts">
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";

  interface Props {
    messageId: string;
    controller: ZeroVirtualListController<AgentEventRow> | undefined;
    permalinkID: string | null;
  }

  const { messageId, controller, permalinkID }: Props = $props();

  const span = $derived(permalinkID === messageId ? controller?.spanOf(messageId) : undefined);
</script>

<div data-turn-head="" class="relative mx-auto h-2 w-full max-w-3xl">
  {#if span !== undefined}
    <div
      aria-hidden="true"
      data-permalink-ring=""
      class="pointer-events-none absolute inset-x-0 top-0 z-[1] rounded-2xl"
      style:height="{span.size}px"
    ></div>
  {/if}
</div>
