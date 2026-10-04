<script lang="ts">
  import type { CompactionRow } from "$lib/components/agents/model";
  import FoldVertical from "@lucide/svelte/icons/fold-vertical";
  import { m } from "@reintersect/copy/messages";
  import { Checkpoint, Shimmer } from "@reintersect/ui";
  import { formatDuration } from "$lib/components/agents/messages";

  interface Props {
    row: CompactionRow;
    visible: boolean;
  }

  const { row, visible }: Props = $props();

  const pending = $derived(row.state.status === "pending");

  let nowMs = $state(Date.now());

  const elapsedMs = $derived(Math.max(0, nowMs - row.createdAt));

  $effect(() => {
    if (!(pending && visible)) return;

    const delayMs = 1000 - (elapsedMs % 1000);
    const timer = setTimeout(() => (nowMs = Date.now()), delayMs);

    return () => clearTimeout(timer);
  });

  const withDuration = (base: string, durationMs: number) =>
    durationMs < 1000
      ? base
      : m.common_labels_label_with_duration({ label: base, duration: formatDuration(durationMs) });

  const label = $derived(
    row.state.status === "done"
      ? withDuration(m.agents_compaction_done(), row.state.durationMs)
      : withDuration(m.agents_compaction_running(), elapsedMs),
  );
</script>

{#if visible}
  <div
    class="mx-auto w-full max-w-3xl px-0 pb-2 md:px-[var(--agent-row-inset,1.5rem)] overflow-hidden"
  >
    <div class="overflow-hidden">
      <Checkpoint.Root class="gap-2">
        <Checkpoint.Icon>
          <FoldVertical class="size-4 shrink-0" />
        </Checkpoint.Icon>
        <Shimmer as="span" active={pending} class="text-sm tabular-nums whitespace-nowrap">
          {label}
        </Shimmer>
      </Checkpoint.Root>
    </div>
  </div>
{/if}
