<script lang="ts">
  import type { HarnessMonitorStep, HarnessStepPart } from "./types";
  import { Option } from "effect";
  import {
    taskActions,
    useActivityNavigation,
  } from "$lib/components/agents/activity/activityNavigation";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { taskPhase } from "$lib/components/agents/activity/conversationTasks";
  import TaskActions from "$lib/components/agents/activity/TaskActions.svelte";
  import TaskStepLabel from "$lib/components/agents/activity/TaskStepLabel.svelte";
  import { taskName } from "$lib/components/agents/activity/taskKind";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import HarnessDetailStep from "./HarnessDetailStep.svelte";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getHarnessStepActivity, getStepErrorText } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";
  import { getMonitorTaskActivity } from "./taskStepActivity";

  interface Props {
    part: HarnessStepPart;
    step: HarnessMonitorStep;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, step, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const conversationActivity = useConversationActivity();
  const navigation = useActivityNavigation();
  const detail = useHarnessStepDetail(() => ({
    part,
    step,
    partIndex,
    disclosureKey,
    loads: false,
  }));

  const task = $derived(
    conversationActivity?.stepTask({ toolCallId: part.toolCallId, kind: "Monitor" }),
  );
  const phase = $derived(
    task === undefined
      ? undefined
      : taskPhase({ task, turnLive: conversationActivity?.turnLive ?? false }),
  );
  const activity = $derived(
    task === undefined || phase === undefined
      ? undefined
      : Option.getOrElse(getMonitorTaskActivity({ step, task, phase }), () =>
          getHarnessStepActivity(part),
        ),
  );
  const actions = $derived(task === undefined ? [] : taskActions({ navigation, task }));
  const name = $derived(task === undefined ? "" : taskName(task));

  const command = $derived(detail.step.command?.trim() ?? "");
  const watched = $derived(command === "" ? (detail.step.url?.trim() ?? "") : `$ ${command}`);
  const summary = $derived(task?.summary?.trim() ?? "");
  const errorText = $derived(
    getStepErrorText(detail.part) || (task?.state === "Failed" ? summary : ""),
  );
  const expandable = $derived(watched !== "" || errorText !== "" || actions.length > 0);
</script>

{#snippet detailContent()}
  <div class="space-y-2 pb-1" data-monitor-detail>
    {#if watched}
      <div class="overflow-hidden rounded-lg border border-white/10 bg-zinc-900 text-zinc-100">
        <code class="block px-3 py-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
          {watched}
        </code>
      </div>
    {/if}

    {#if errorText}
      <HarnessStepError text={errorText} />
    {/if}

    <TaskActions {actions} {name} />
  </div>
{/snippet}

{#if task && phase && activity}
  <ChainStep
    isLast={isLast && !detail.failed}
    {expandable}
    detail={detailContent}
    open={detail.open}
    onOpenChange={detail.toggle}
    busy={detail.busy}
    triggerAttachment={detail.attach}
  >
    <TaskStepLabel {activity} shimmer={shimmer || phase === "running"} {task} {phase} mono />
  </ChainStep>
  <StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
{:else}
  <HarnessDetailStep {part} {step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{/if}
