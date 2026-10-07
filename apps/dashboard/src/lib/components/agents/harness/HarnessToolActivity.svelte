<script lang="ts">
  import type { StepCodeBlock } from "./harnessStepActivity";
  import type { HarnessStepPart, HarnessToolStep } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { Option } from "effect";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import StoredOutputState from "$lib/components/agents/parts/StoredOutputState.svelte";
  import StoredOutputSummary from "$lib/components/agents/parts/StoredOutputSummary.svelte";
  import {
    largeOutputAsPlaintext,
    storedToolOutputOf,
  } from "$lib/components/agents/parts/storedToolOutput";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getHarnessStepActivity, getStepErrorText, stepCodeBlock } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";

  interface Props {
    part: HarnessStepPart;
    step: HarnessToolStep;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, step, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const detail = useHarnessStepDetail(() => ({
    part,
    step,
    partIndex,
    disclosureKey,
    summarizes: true,
  }));

  const activity = $derived(getHarnessStepActivity(part));
  const input = $derived(Option.getOrUndefined(stepCodeBlock(detail.step.input)));
  const storedOutput = $derived(Option.getOrUndefined(storedToolOutputOf(detail.step.output)));
  const output = $derived(
    Option.getOrUndefined(Option.map(stepCodeBlock(detail.step.output), largeOutputAsPlaintext)),
  );
  const errorText = $derived(getStepErrorText(detail.part));
  const expandable = $derived(
    detail.pending || input !== undefined || output !== undefined || errorText !== "",
  );
</script>

{#snippet codeSection(label: string, block: StepCodeBlock)}
  <section class="[&>div]:mt-1 [&>div]:mb-3">
    <h4 class="text-muted-foreground text-xs">{label}</h4>
    <InteractiveCodeBlock language={block.language} content={block.content} />
  </section>
{/snippet}

{#snippet detailContent()}
  <div data-harness-tool-detail>
    {#if input}
      {@render codeSection(m.common_labels_input(), input)}
    {/if}
    {#if storedOutput}
      <section class="[&>div]:mt-1 [&>div]:mb-3">
        <h4 class="text-muted-foreground text-xs">{m.agents_activity_tool_call_output()}</h4>
        <StoredOutputSummary output={storedOutput} />
      </section>
      {#if detail.storedStatus}
        <StoredOutputState status={detail.storedStatus} onRetry={detail.retry} />
      {/if}
    {:else if output}
      {@render codeSection(m.agents_activity_tool_call_output(), output)}
    {/if}
    {#if errorText}
      <HarnessStepError text={errorText} />
    {/if}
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
  <PartActivity {activity} shimmer={shimmer || detail.storedStatus === "loading"} />
</ChainStep>
<StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
