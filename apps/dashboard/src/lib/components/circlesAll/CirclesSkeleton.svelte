<script module lang="ts">
  const NAME_WIDTHS = ["w-28", "w-40", "w-32", "w-24", "w-36", "w-28"] as const;
</script>

<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { Array } from "effect";

  interface Props {
    rows?: number;
  }

  const { rows = NAME_WIDTHS.length }: Props = $props();

  const widths = $derived(Array.take(NAME_WIDTHS, Math.max(rows, 1)));
</script>

<SkeletonContext group="circles-all-skeleton" timeToShowMs={300}>
  <ul class="flex flex-col" aria-hidden="true">
    {#each widths as width, row (row)}
      <li class="flex h-10 items-center gap-3">
        <Skeleton class="size-5 shrink-0 rounded-sm" />
        <Skeleton class="h-4 {width}" />
      </li>
    {/each}
  </ul>
</SkeletonContext>
