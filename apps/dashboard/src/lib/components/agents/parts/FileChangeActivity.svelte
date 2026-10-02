<script lang="ts">
  import type { CodingToolPart } from "./codingActivity";
  import { nestedDisclosureKey } from "$lib/components/agents/disclosure";
  import ChainStep from "./ChainStep.svelte";
  import { getCodingToolName, getFileChangeOutput } from "./codingActivity";
  import { getCodingActivityLabelParts } from "./codingLabels";
  import FileChangeStep from "./FileChangeStep.svelte";
  import PartActivity from "./PartActivity.svelte";

  interface Props {
    part: CodingToolPart;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const output = $derived(getFileChangeOutput(part));
  const operation = $derived(getCodingToolName(part));
  const labelParts = $derived(getCodingActivityLabelParts(part));
  const activity = $derived({
    icon: { type: "file" } as const,
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
  });
</script>

{#if output?.changes.length}
  {#each output.changes as change, index (`${part.toolCallId}-${change.path}-${index}`)}
    <FileChangeStep
      {change}
      {operation}
      {partIndex}
      isLast={isLast && index === output.changes.length - 1}
      shimmer={shimmer && index === output.changes.length - 1}
      disclosureKey={nestedDisclosureKey(disclosureKey, `change-${index}`)}
    />
  {/each}
{:else}
  <ChainStep {isLast}>
    <PartActivity {activity} {shimmer} />
  </ChainStep>
{/if}
