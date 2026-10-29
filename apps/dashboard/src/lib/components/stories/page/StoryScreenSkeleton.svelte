<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  const BODY_LINES = ["w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"] as const;
</script>

<div class="flex flex-col" aria-hidden="true" data-story-skeleton="">
  <div class="flex h-[1.875rem] items-center gap-2.5">
    <Skeleton class="size-7 rounded-md" />
    <Skeleton class="h-6 w-3/5 max-w-md" />
  </div>
  <Skeleton class="mt-2.5 h-4 w-2/5 max-w-xs" />

  <Skeleton class="mt-7 h-4 w-16" />
  <div class="mt-3 flex flex-col gap-2.5">
    {#each BODY_LINES as width, index (index)}
      <Skeleton class="h-4 {width}" />
    {/each}
  </div>
</div>
