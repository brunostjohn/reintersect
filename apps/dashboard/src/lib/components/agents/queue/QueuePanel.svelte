<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import { useIsPhone } from "@reintersect/ui";
  import QueuePanelView from "./QueuePanelView.svelte";
  import { resolveQueuePauseReason } from "./queuePanelState";

  interface Props {
    core: ConversationCore;
  }

  const { core }: Props = $props();

  const isPhone = useIsPhone();

  const queueItems = $derived(core.queue.items);
  const pauseReason = $derived(
    resolveQueuePauseReason({
      queueCount: queueItems.length,
      queuePausedAt: core.queuePausedAt,
      hasError: core.hasError,
    }),
  );
</script>

<QueuePanelView
  {queueItems}
  todos={core.todos}
  {pauseReason}
  showAvatars={core.hasMultipleParticipants}
  turnActive={core.generation.isGenerating}
  canSteer={core.capabilities.steer}
  compact={isPhone.current}
  unavailable={core.queue.unavailable}
  isPendingFor={(id) => core.queue.isPendingFor(id)}
  onRemove={(id) => core.queue.remove(id)}
  onSendNow={(id) => core.queue.sendNow(id)}
  onDrop={(intent) => core.queue.reorder(intent)}
  onResume={() => core.queue.resume()}
  onRetryQueue={() => core.queue.retry()}
/>
