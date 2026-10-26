<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { ACTIVITY_CTA_BODY } from "./activityCta";
</script>

<div class={ACTIVITY_CTA_BODY} aria-hidden="true" data-cta-skeleton="">
  <Skeleton class="mb-4 size-10 rounded-lg" />
  <Skeleton class="h-6 w-72 max-w-full" />
  <Skeleton class="mt-2 h-4 w-48" />
  <Skeleton class="mt-2 h-4 w-96 max-w-full" />
  <div class="mt-5 flex gap-2">
    <Skeleton class="h-10 w-28 rounded-md" />
    <Skeleton class="h-10 w-24 rounded-md" />
  </div>
  <Skeleton class="mt-10 h-4 w-40" />
  {#each [0, 1, 2] as row (row)}
    <div class="mt-3 flex gap-3">
      <Skeleton class="size-8 shrink-0 rounded-full" />
      <div class="flex flex-1 flex-col gap-1.5 pt-1">
        <Skeleton class="h-3 w-28" />
        <Skeleton class="h-3 w-3/4" />
      </div>
    </div>
  {/each}
</div>
