<script lang="ts">
  import type { CompactionRow } from "$lib/components/agents/model";
  import FoldVertical from "@lucide/svelte/icons/fold-vertical";
  import { Checkpoint, Shimmer } from "@reintersect/ui";
  import { formatDuration } from "$lib/components/agents/messages";
  import { PENDING_COMPACTION_VISIBILITY_MAX_MS } from "$lib/components/agents/model";

  interface Props {
    row: CompactionRow;
    working: boolean;
  }

  const { row, working }: Props = $props();

  const pending = $derived(row.state.status === "pending");

  let nowMs = $state(Date.now());

  const elapsedMs = $derived(Math.max(0, nowMs - row.createdAt));
  const visible = $derived(
    !pending || (working && elapsedMs < PENDING_COMPACTION_VISIBILITY_MAX_MS),
  );

  $effect(() => {
    if (!(pending && visible)) return;

    const delayMs = 1000 - (elapsedMs % 1000);
    const timer = setTimeout(() => (nowMs = Date.now()), delayMs);

    return () => clearTimeout(timer);
  });

  const withDuration = (base: string, durationMs: number) =>
    durationMs < 1000 ? base : `${base} (${formatDuration(durationMs)})`;

  const label = $derived(
    row.state.status === "done"
      ? withDuration("Compacted context.", row.state.durationMs)
      : withDuration("Compacting context…", elapsedMs),
  );
</script>

{#if visible}
  <div class="mx-auto w-full max-w-3xl px-0 pb-12 md:px-6 overflow-hidden">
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
