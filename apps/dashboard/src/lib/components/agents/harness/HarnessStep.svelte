<script lang="ts">
  import type { HarnessStepPart } from "./types";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import WebSearchSources from "$lib/components/agents/parts/WebSearchSources.svelte";
  import AgentCallStep from "./AgentCallStep.svelte";
  import BackgroundCommandStep from "./BackgroundCommandStep.svelte";
  import HarnessDetailStep from "./HarnessDetailStep.svelte";
  import HarnessToolActivity from "./HarnessToolActivity.svelte";
  import { getHarnessStepActivity } from "./harnessStepActivity";
  import MonitorStep from "./MonitorStep.svelte";
  import SubagentStep from "./SubagentStep.svelte";

  interface Props {
    part: HarnessStepPart;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, disclosureKey }: Props = $props();
</script>

{#if part.step.kind === "subagent"}
  <SubagentStep {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if part.step.kind === "backgroundCommand"}
  <BackgroundCommandStep {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if part.step.kind === "agentCall"}
  <AgentCallStep {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if part.step.kind === "monitor"}
  <MonitorStep {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if part.step.kind === "tool"}
  <HarnessToolActivity {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{:else if part.step.kind === "webSearch"}
  <ChainStep {isLast}>
    <PartActivity activity={getHarnessStepActivity(part)} {shimmer} />
    {#if part.step.sources.length > 0}
      <div class="col-start-2 mt-1.5">
        <WebSearchSources sources={part.step.sources} />
      </div>
    {/if}
  </ChainStep>
{:else}
  <HarnessDetailStep {part} step={part.step} {partIndex} {isLast} {shimmer} {disclosureKey} />
{/if}
