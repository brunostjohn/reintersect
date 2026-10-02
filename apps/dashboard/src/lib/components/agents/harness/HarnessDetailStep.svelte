<script lang="ts">
  import type { HarnessDetailStep, HarnessStepPart } from "./types";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import ClampedMarkdown from "./ClampedMarkdown.svelte";
  import HarnessStepError from "./HarnessStepError.svelte";
  import { getDetailStepSections } from "./harnessDetailActivity";
  import { getHarnessStepActivity, getStepErrorText } from "./harnessStepActivity";
  import { useHarnessStepDetail } from "./harnessStepDetail.svelte";

  interface Props {
    part: HarnessStepPart;
    step: HarnessDetailStep;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, step, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const LOADED_SECTIONS: ReadonlySet<HarnessDetailStep["kind"]> = new Set(["webPage", "plan"]);

  const detail = useHarnessStepDetail(() => ({
    part,
    step,
    partIndex,
    disclosureKey,
    loads: LOADED_SECTIONS.has(step.kind),
  }));

  const activity = $derived(getHarnessStepActivity(part));
  const sections = $derived(getDetailStepSections(detail.step));
  const errorText = $derived(getStepErrorText(detail.part));
  const expandable = $derived(detail.pending || sections.length > 0 || errorText !== "");
</script>

{#snippet detailContent()}
  <div class="space-y-3 pb-1" data-harness-step-detail>
    {#each sections as section, index (index)}
      <section>
        {#if section.label}
          <h4 class="text-muted-foreground mb-1 text-xs">{section.label}</h4>
        {/if}
        <ClampedMarkdown content={section.content} />
      </section>
    {/each}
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
  <PartActivity {activity} {shimmer} />
</ChainStep>
<StepDetailFailure failed={detail.failed} {isLast} onRetry={detail.retry} />
