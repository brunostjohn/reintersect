<script lang="ts">
  import type { ConversationTask, TaskPhase } from "./types";
  import { formatElapsed } from "$lib/components/agents/parts/codingActivity";
  import { taskElapsedMs } from "./conversationTasks";

  interface Props {
    task: Pick<ConversationTask, "startedAt" | "finishedAt" | "updatedAt">;
    phase: TaskPhase;
  }

  const SECOND_MS = 1000;

  const { task, phase }: Props = $props();

  const startedAt = $derived(task.startedAt);
  const ticking = $derived(phase === "running");

  let nowMs = $state(Date.now());

  $effect(() => {
    if (!ticking) return;

    const untilNextSecond = SECOND_MS - ((nowMs - startedAt) % SECOND_MS);
    const timer = setTimeout(() => (nowMs = Date.now()), untilNextSecond);

    return () => clearTimeout(timer);
  });

  const elapsedMs = $derived(taskElapsedMs({ task, phase, nowMs }));
</script>

{#if elapsedMs >= SECOND_MS}
  <span data-task-elapsed class="text-muted-foreground/70 shrink-0 text-xs tabular-nums">
    {formatElapsed(elapsedMs)}
  </span>
{/if}
