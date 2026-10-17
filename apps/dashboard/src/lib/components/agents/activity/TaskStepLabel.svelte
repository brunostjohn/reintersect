<script lang="ts">
  import type { PartActivity as PartActivityShape } from "$lib/components/agents/parts/activity";
  import type { ConversationTask, TaskPhase } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import { isTaskPhaseOngoing } from "./conversationTasks";
  import TaskElapsed from "./TaskElapsed.svelte";

  interface Props {
    activity: PartActivityShape;
    shimmer: boolean;
    task: ConversationTask;
    phase: TaskPhase;
    mono?: boolean;
  }

  const { activity, shimmer, task, phase, mono = false }: Props = $props();

  const latest = $derived(isTaskPhaseOngoing(phase) ? (task.activity?.trim() ?? "") : "");
</script>

{#snippet elapsed()}
  <TaskElapsed {task} {phase} />
{/snippet}

<PartActivity {activity} {shimmer} suffix={elapsed} />

{#if latest}
  <span
    data-task-activity
    class={cn(
      "text-muted-foreground/80 col-start-2 block min-w-0 text-xs leading-5",
      mono && "font-mono text-[11px]",
    )}
  >
    <PopInLine text={latest} changeKey={latest} class="leading-5" />
  </span>
{/if}
