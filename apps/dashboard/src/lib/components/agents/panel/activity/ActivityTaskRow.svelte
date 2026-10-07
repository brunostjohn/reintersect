<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import type { ActivityTransports } from "./types.ts";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import PanelRightOpenIcon from "@lucide/svelte/icons/panel-right-open";
  import { m } from "@reintersect/copy/messages";
  import { cn, Shimmer } from "@reintersect/ui";
  import { isTaskPhaseOngoing, taskPhase } from "$lib/components/agents/activity/conversationTasks";
  import TaskElapsed from "$lib/components/agents/activity/TaskElapsed.svelte";
  import { TASK_KIND_ICONS, taskName } from "$lib/components/agents/activity/taskKind";
  import {
    activityRowAction,
    taskLatestLine,
    taskOutputTarget,
    taskPhaseLabel,
  } from "./activityRows";
  import CommandTerminalAction from "./CommandTerminalAction.svelte";
  import TaskOutputLog from "./TaskOutputLog.svelte";

  interface Props {
    task: ConversationTask;
    turnLive: boolean;
    expanded: boolean;
    active: boolean;
    transports: ActivityTransports;
    onOpenSubagent: (taskId: string) => void;
    onToggleOutput: (taskId: string) => void;
    onAttachTerminal: (taskId: string) => void;
  }

  const {
    task,
    turnLive,
    expanded,
    active,
    transports,
    onOpenSubagent,
    onToggleOutput,
    onAttachTerminal,
  }: Props = $props();

  const rowId = $props.id();
  const outputId = `${rowId}-output`;
  const stateId = `${rowId}-state`;

  const phase = $derived(taskPhase({ task, turnLive }));
  const action = $derived(activityRowAction(task));
  const outputTarget = $derived(taskOutputTarget(task));
  const name = $derived(taskName(task));
  const latest = $derived(taskLatestLine(task, phase));
  const KindIcon = $derived(TASK_KIND_ICONS[task.kind]);
  const monoName = $derived(task.kind === "Command");
  const monoLine = $derived(
    task.kind === "Command" || task.kind === "BackgroundCommand" || task.kind === "Monitor",
  );
  const attachCandidate = $derived(
    task.kind === "Command" && task.state === "Running" && task.commandId !== null,
  );

  const rowClass =
    "flex w-full min-w-0 items-start gap-2.5 rounded-md px-2 py-1.5 text-left max-md:py-2.5";
  const interactiveClass =
    "hover:bg-muted/50 focus-visible:ring-ring cursor-pointer transition-colors focus-visible:ring-2 focus-visible:outline-none active:bg-muted/70";
</script>

{#snippet content()}
  <span class="text-muted-foreground flex h-5 w-4 shrink-0 items-center justify-center">
    <KindIcon class="size-3.5" />
  </span>

  <span class="flex min-w-0 grow flex-col">
    <span class="flex min-w-0 items-baseline gap-2">
      <Shimmer
        as="span"
        active={phase === "running"}
        class={cn(
          "text-foreground min-w-0 truncate leading-5",
          monoName ? "font-mono text-xs" : "text-[13px]",
        )}
        title={name}
        data-task-name
      >
        {name}
      </Shimmer>

      <span id={stateId} class="ml-auto flex shrink-0 items-baseline gap-1.5">
        <span
          class={cn(
            "text-xs",
            phase === "failed" ? "text-destructive" : "text-muted-foreground",
          )}
          data-task-state={phase}
        >
          {taskPhaseLabel(phase)}
        </span>
        <TaskElapsed {task} {phase} />
      </span>
    </span>

    {#if latest}
      <span
        class={cn(
          "min-w-0 truncate leading-5",
          isTaskPhaseOngoing(phase) ? "text-muted-foreground" : "text-muted-foreground/70",
          monoLine ? "font-mono text-[11px]" : "text-xs",
        )}
        title={latest}
        data-task-activity
      >
        {latest}
      </span>
    {/if}
  </span>

  {#if action === "openSubagent"}
    <PanelRightOpenIcon class="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
  {:else if action === "toggleOutput"}
    <ChevronDownIcon
      class={cn(
        "text-muted-foreground mt-0.5 size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
        expanded && "rotate-180",
      )}
      aria-hidden="true"
    />
  {/if}
{/snippet}

<div class="flex flex-col" data-activity-task={task.id} data-task-kind={task.kind}>
  <div class="flex min-w-0 items-start gap-1">
    {#if action === "openSubagent"}
      <button
        type="button"
        class={cn(rowClass, interactiveClass)}
        aria-label={m.agents_panel_activity_open_subagent({ name })}
        aria-describedby={stateId}
        data-activity-action="openSubagent"
        onclick={() => onOpenSubagent(task.id)}
      >
        {@render content()}
      </button>
    {:else if action === "toggleOutput"}
      <button
        type="button"
        class={cn(rowClass, interactiveClass)}
        aria-label={m.agents_panel_activity_toggle_output({ name })}
        aria-describedby={stateId}
        aria-expanded={expanded}
        aria-controls={expanded ? outputId : undefined}
        data-activity-action="toggleOutput"
        onclick={() => onToggleOutput(task.id)}
      >
        {@render content()}
      </button>
    {:else}
      <div class={rowClass}>{@render content()}</div>
    {/if}

    {#if attachCandidate}
      <span class="flex h-8 shrink-0 items-center max-md:h-11">
        <CommandTerminalAction {task} {name} onAttach={() => onAttachTerminal(task.id)} />
      </span>
    {/if}
  </div>

  {#if expanded && outputTarget !== undefined}
    <div class="pl-8">
      <TaskOutputLog
        id={outputId}
        target={outputTarget}
        live={active && phase === "running"}
        {transports}
      />
    </div>
  {/if}
</div>
