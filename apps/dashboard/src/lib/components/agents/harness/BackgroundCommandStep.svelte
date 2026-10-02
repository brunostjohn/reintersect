<script lang="ts">
  import type { HarnessBackgroundCommandStep, HarnessStepPart } from "./types";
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
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getHarnessStepActivity, getStepErrorText } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";
  import { getBackgroundCommandTaskActivity } from "./taskStepActivity";

  interface Props {
    part: HarnessStepPart;
    step: HarnessBackgroundCommandStep;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, step, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const conversationActivity = useConversationActivity();
  const navigation = useActivityNavigation();
  const detail = useHarnessStepDetail(() => ({ part, step, partIndex, disclosureKey }));

  const task = $derived(
    conversationActivity?.stepTask({ toolCallId: part.toolCallId, kind: "BackgroundCommand" }),
  );
  const phase = $derived(
    task === undefined
      ? undefined
      : taskPhase({ task, turnLive: conversationActivity?.turnLive ?? false }),
  );
  const actions = $derived(task === undefined ? [] : taskActions({ navigation, task }));
  const name = $derived(task === undefined ? "" : taskName(task));

  const description = $derived(detail.step.description?.trim() ?? "");
  const summary = $derived(task?.summary?.trim() ?? "");
  const errorText = $derived(
    getStepErrorText(detail.part) || (task?.state === "Failed" ? summary : ""),
  );
</script>

{#snippet detailContent()}
  <div class="space-y-2 pb-1" data-background-command-detail>
    {#if description}
      <p class="text-muted-foreground text-xs">{description}</p>
    {/if}

    <div class="overflow-hidden rounded-lg border border-white/10 bg-zinc-900 text-zinc-100">
      <code class="block px-3 py-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
        $ {detail.step.command}
      </code>
    </div>

    {#if errorText}
      <HarnessStepError text={errorText} />
    {/if}

    <TaskActions {actions} {name} />
  </div>
{/snippet}

<ChainStep
  isLast={isLast && !detail.failed}
  expandable
  detail={detailContent}
  open={detail.open}
  onOpenChange={detail.toggle}
  busy={detail.busy}
  triggerAttachment={detail.attach}
>
  {#if task && phase}
    <TaskStepLabel
      activity={getBackgroundCommandTaskActivity({ step, phase })}
      shimmer={shimmer || phase === "running"}
      {task}
      {phase}
      mono
    />
  {:else}
    <PartActivity activity={getHarnessStepActivity(part)} {shimmer} />
  {/if}
</ChainStep>
<StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
