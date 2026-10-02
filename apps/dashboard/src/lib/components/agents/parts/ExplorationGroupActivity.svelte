<script lang="ts">
  import type { GroupedCodingPart } from "./chainGroups";
  import FolderSearchIcon from "@lucide/svelte/icons/folder-search";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import ChainStep from "./ChainStep.svelte";
  import CountedLine from "./CountedLine.svelte";
  import {
    distinctExplorationSubjects,
    explorationGroupLabel,
    explorationGroupLabelParts,
    isExplorationGroupOngoing,
  } from "./chainGroups";

  interface Props {
    parts: ReadonlyArray<GroupedCodingPart>;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const subjects = $derived(distinctExplorationSubjects(parts));
  const label = $derived(explorationGroupLabel(parts));
  const labelParts = $derived(explorationGroupLabelParts(parts));
  const shimmerActive = $derived(shimmer || isExplorationGroupOngoing(parts));

  const open = $derived(disclosure.intent ?? false);
</script>

{#snippet detail()}
  <ul class="space-y-1 py-1">
    {#each subjects as subject (subject)}
      <li
        class="text-muted-foreground min-w-0 break-all font-mono text-[13px] leading-5"
        title={subject}
      >
        {subject}
      </li>
    {/each}
  </ul>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={disclosure.set}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <FolderSearchIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    {#if labelParts}
      <CountedLine {...labelParts} shimmer={shimmerActive} />
    {:else}
      <PopInLine text={label} changeKey={label} shimmer={shimmerActive} class="text-sm leading-5" />
    {/if}
  </span>
</ChainStep>
