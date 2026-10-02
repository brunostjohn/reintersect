<script lang="ts">
  import type { HarnessStepPart, HarnessSubagentStep } from "./types";
  import { m } from "@reintersect/copy/messages";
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
  import ClampedMarkdown from "./ClampedMarkdown.svelte";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getHarnessStepActivity, getStepErrorText } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";
  import { getSubagentTaskActivity } from "./taskStepActivity";

  interface Props {
    part: HarnessStepPart;
    step: HarnessSubagentStep;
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
    conversationActivity?.stepTask({ toolCallId: part.toolCallId, kind: "Subagent" }),
  );
  const phase = $derived(
    task === undefined
      ? undefined
      : taskPhase({ task, turnLive: conversationActivity?.turnLive ?? false }),
  );
  const actions = $derived(task === undefined ? [] : taskActions({ navigation, task }));
  const name = $derived(task === undefined ? "" : taskName(task));

  const brief = $derived(detail.step.prompt?.trim() ?? "");
  const summary = $derived(task?.summary?.trim() ?? "");
  const result = $derived(
    detail.step.result?.trim() || (task?.state === "Completed" ? summary : ""),
  );
  const errorText = $derived(
    getStepErrorText(detail.part) || (task?.state === "Failed" ? summary : ""),
  );
  const expandable = $derived(
    detail.pending || brief !== "" || result !== "" || errorText !== "" || actions.length > 0,
  );
</script>

{#snippet markdownSection(label: string, content: string)}
  <section>
    <h4 class="text-muted-foreground mb-1 text-xs">{label}</h4>
    <ClampedMarkdown {content} />
  </section>
{/snippet}

{#snippet detailContent()}
  <div class="space-y-3 pb-1" data-subagent-detail>
    {#if brief}
      {@render markdownSection(m.agents_activity_subagent_brief(), brief)}
    {/if}
    {#if result}
      {@render markdownSection(m.agents_activity_subagent_result(), result)}
    {/if}
    {#if errorText}
      <HarnessStepError text={errorText} />
    {/if}
    <TaskActions {actions} {name} />
  </div>
{/snippet}

<ChainStep
  isLast={isLast && !detail.failed}
  {expandable}
  detail={detailContent}
  open={detail.open}
  onOpenChange={detail.toggle}
  busy={detail.busy}
  triggerAttachment={detail.attach}
>
  {#if task && phase}
    <TaskStepLabel
      activity={getSubagentTaskActivity({ step, task, phase })}
      shimmer={shimmer || phase === "running"}
      {task}
      {phase}
    />
  {:else}
    <PartActivity activity={getHarnessStepActivity(part)} {shimmer} />
  {/if}
</ChainStep>
<StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
