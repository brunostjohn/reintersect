<script lang="ts">
  import type { GroupedCodingPart } from "./chainGroups";
  import GlobeIcon from "@lucide/svelte/icons/globe";
  import ChainStep from "./ChainStep.svelte";
  import CodingToolActivity from "./CodingToolActivity.svelte";
  import CountedLine from "./CountedLine.svelte";
  import { browserGroupLabelParts } from "./codingBrowserActivity";

  interface Props {
    parts: ReadonlyArray<GroupedCodingPart>;
    isLast: boolean;
    shimmer: boolean;
  }

  const { parts, isLast, shimmer }: Props = $props();

  const labelParts = $derived(browserGroupLabelParts(parts));

  let open = $state(false);
</script>

{#snippet detail()}
  <div class="pt-1" data-browser-steps>
    {#each parts as entry, index (entry.partIndex)}
      <CodingToolActivity
        part={entry.codingPart}
        isLast={index === parts.length - 1}
        shimmer={false}
      />
    {/each}
  </div>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={(next) => (open = next)}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <GlobeIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    <CountedLine {...labelParts} {shimmer} />
  </span>
</ChainStep>
