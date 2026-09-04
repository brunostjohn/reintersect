<script lang="ts">
  import type { GroupedCodingPart } from "./chainGroups";
  import BookOpenIcon from "@lucide/svelte/icons/book-open";
  import ChainStep from "./ChainStep.svelte";
  import CountedLine from "./CountedLine.svelte";
  import { distinctReadPaths, isReadGroupOngoing, readGroupLabelParts } from "./chainGroups";

  interface Props {
    parts: ReadonlyArray<GroupedCodingPart>;
    isLast: boolean;
    shimmer: boolean;
  }

  const { parts, isLast, shimmer }: Props = $props();

  const paths = $derived(distinctReadPaths(parts));
  const labelParts = $derived(readGroupLabelParts(parts));
  const shimmerActive = $derived(shimmer || isReadGroupOngoing(parts));

  let open = $state(false);
</script>

{#snippet detail()}
  <ul class="space-y-1 py-1">
    {#each paths as path (path)}
      <li
        class="text-muted-foreground min-w-0 break-all font-mono text-[13px] leading-5"
        title={path}
      >
        {path}
      </li>
    {/each}
  </ul>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={(next) => (open = next)}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <BookOpenIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline leading-5">
    <CountedLine {...labelParts} shimmer={shimmerActive} />
  </span>
</ChainStep>
