<script lang="ts">
  import type { HarnessAgentCallStep, HarnessStepPart } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Option, pipe, String } from "effect";
  import {
    taskActions,
    useActivityNavigation,
  } from "$lib/components/agents/activity/activityNavigation";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import TaskActions from "$lib/components/agents/activity/TaskActions.svelte";
  import { taskName } from "$lib/components/agents/activity/taskKind";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import AgentCallAgents from "./AgentCallAgents.svelte";
  import { agentCallPhase, getAgentCallActivity } from "./agentCallActivity";
  import ClampedMarkdown from "./ClampedMarkdown.svelte";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getStepErrorText, sentenceCase } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";

  interface Props {
    part: HarnessStepPart;
    step: HarnessAgentCallStep;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, step, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const conversationActivity = useConversationActivity();
  const navigation = useActivityNavigation();
  const detail = useHarnessStepDetail(() => ({ part, step, partIndex, disclosureKey }));

  const agents = $derived(
    detail.step.targets.map((target) => ({
      target,
      task: conversationActivity?.agentTask(target.agentIds),
    })),
  );
  const only = $derived(agents.length === 1 ? agents[0] : undefined);
  const onlyTask = $derived(only?.task);
  const name = $derived(
    pipe(
      Option.fromNullable(onlyTask?.description.trim()),
      Option.filter(String.isNonEmpty),
      Option.map(sentenceCase),
    ),
  );
  const activity = $derived(
    getAgentCallActivity({
      step: detail.step,
      phase: agentCallPhase(detail.part, detail.step),
      name,
    }),
  );
  const actions = $derived(
    onlyTask === undefined ? [] : taskActions({ navigation, task: onlyTask }),
  );
  const actionName = $derived(onlyTask === undefined ? "" : taskName(onlyTask));

  const listed = $derived(detail.step.action === "wait" && agents.length > 1);
  const message = $derived(detail.step.message?.trim() ?? "");
  const reply = $derived(
    detail.step.action === "wait" && !listed ? (only?.target.reply?.trim() ?? "") : "",
  );
  const errorText = $derived(getStepErrorText(detail.part) || (detail.step.reason?.trim() ?? ""));
  const expandable = $derived(
    detail.pending ||
      message !== "" ||
      reply !== "" ||
      errorText !== "" ||
      listed ||
      actions.length > 0,
  );
</script>

{#snippet markdownSection(label: string, content: string)}
  <section>
    <h4 class="text-muted-foreground mb-1 text-xs">{label}</h4>
    <ClampedMarkdown {content} />
  </section>
{/snippet}

{#snippet detailContent()}
  <div class="space-y-3 pb-1" data-agent-call-detail>
    {#if message}
      {@render markdownSection(m.agents_activity_agent_call_message(), message)}
    {/if}
    {#if reply}
      {@render markdownSection(m.agents_activity_agent_call_reply(), reply)}
    {/if}
    {#if listed}
      <AgentCallAgents {agents} truncated={detail.step.truncated} />
    {/if}
    {#if errorText}
      <HarnessStepError text={errorText} />
    {/if}
    <TaskActions {actions} name={actionName} />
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
  <PartActivity {activity} {shimmer} />
</ChainStep>
<StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
