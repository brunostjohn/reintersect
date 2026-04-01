<script lang="ts">
  import { Sidebar, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    /** Number of person rows to show while loading */
    rowCount?: number;
  }

  const { rowCount = 3 }: Props = $props();

  const nameLineWidths = ["max-w-[7.5rem]", "max-w-[10rem]", "max-w-[8rem]"] as const;
</script>

<SkeletonContext group="people-skeleton" timeToShowMs={300}>
  {#each Array(rowCount) as _, i (i)}
    <Sidebar.MenuItem {...testIdProps("personSkeleton")}>
      <Sidebar.MenuButton
        isActive={false}
        aria-disabled="true"
        class="pointer-events-none opacity-100"
      >
        <div class="flex w-full min-w-0 items-center gap-2">
          <Skeleton class="size-4 shrink-0 rounded-full" />
          <Skeleton class="h-4 min-w-0 flex-1 {nameLineWidths[i % nameLineWidths.length]}" />
        </div>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  {/each}
</SkeletonContext>
