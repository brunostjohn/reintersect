<script lang="ts">
  import type { GroupedCodingPart } from "./chainGroups";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { nestedDisclosureKey, useDisclosure } from "$lib/components/agents/disclosure";
  import ChainStep from "./ChainStep.svelte";
  import CountedLine from "./CountedLine.svelte";
  import {
    isMutationGroupOngoing,
    mutationGroupLabelParts,
    pendingMutationPaths,
    pooledFileChanges,
    pooledLineTotals,
  } from "./chainGroups";
  import FileChangeStep from "./FileChangeStep.svelte";
  import ReelNumber from "./ReelNumber.svelte";

  interface Props {
    parts: ReadonlyArray<GroupedCodingPart>;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const changes = $derived(pooledFileChanges(parts));
  const totals = $derived(pooledLineTotals(changes));
  const pendingPaths = $derived(pendingMutationPaths(parts));
  const rowCount = $derived(changes.length + pendingPaths.length);
  const labelParts = $derived(mutationGroupLabelParts(parts));
  const shimmerActive = $derived(shimmer || isMutationGroupOngoing(parts));

  const open = $derived(disclosure.intent ?? false);
</script>

{#snippet detail()}
  <div class="pt-1">
    {#each changes as { change, operation, partIndex }, index (`${change.path}-${index}`)}
      <FileChangeStep
        {change}
        {operation}
        {partIndex}
        isLast={index === rowCount - 1}
        shimmer={false}
        disclosureKey={nestedDisclosureKey(disclosureKey, `change-${index}`)}
      />
    {/each}

    {#if pendingPaths.length > 0}
      <ul class="space-y-3">
        {#each pendingPaths as path (path)}
          <li
            class="text-muted-foreground min-w-0 break-all pl-7 font-mono text-[13px] leading-5"
            title={path}
          >
            {path}…
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={disclosure.set}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <PencilIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline gap-1.5 leading-5">
    <CountedLine {...labelParts} shimmer={shimmerActive} />

    {#if totals.additions > 0}
      <span
        class="shrink-0 font-mono text-[13px] text-emerald-800 tabular-nums dark:text-emerald-400"
      >
        +<ReelNumber
          value={totals.additions}
          label={m.agents_activity_file_lines_added({ count: totals.additions })}
        />
      </span>
    {/if}

    {#if totals.deletions > 0}
      <span class="shrink-0 font-mono text-[13px] text-red-700 tabular-nums dark:text-red-400">
        −<ReelNumber
          value={totals.deletions}
          label={m.agents_activity_file_lines_removed({ count: totals.deletions })}
        />
      </span>
    {/if}
  </span>
</ChainStep>
