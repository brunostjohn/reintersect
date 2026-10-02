<script lang="ts">
  import type { GroupedAssetRead } from "./assetReadGroups";
  import FileCodeIcon from "@lucide/svelte/icons/file-code";
  import { Shimmer } from "@reintersect/ui";
  import { RollingNumber } from "@reintersect/ui/rolling-number";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { getRenderAssetPageActivity, getViewAssetActivity } from "./assetActivity";
  import { assetReadGroupLabel } from "./assetReadGroups";
  import ChainStep from "./ChainStep.svelte";

  interface Props {
    parts: ReadonlyArray<GroupedAssetRead>;
    isLast: boolean;
    shimmer: boolean;
    live: boolean;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, live, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const label = $derived(assetReadGroupLabel(parts));
  const steps = $derived(
    parts.map(({ part, partIndex }) => ({
      partIndex,
      label:
        part.type === "tool-ViewAsset"
          ? getViewAssetActivity(part).label
          : getRenderAssetPageActivity(part).label,
    })),
  );

  const open = $derived(disclosure.intent ?? false);
</script>

{#snippet detail()}
  <ul class="space-y-1 py-1">
    {#each steps as step (step.partIndex)}
      <li class="text-muted-foreground min-w-0 text-[13px] leading-5">{step.label}</li>
    {/each}
  </ul>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={disclosure.set}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <FileCodeIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    <Shimmer
      as="span"
      active={shimmer || label.ongoing}
      class="block min-w-0 truncate text-sm leading-5 tabular-nums"
    >
      {#if live && label.counted}
        {label.counted.before} <RollingNumber value={label.counted.count} />
        {label.counted.after}
      {:else}
        {label.text}
      {/if}
    </Shimmer>
  </span>
</ChainStep>
