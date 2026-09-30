<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="px-4 pb-4 pt-2 sm:px-5" data-testid="provider-group-skeleton">
  <div class="flex min-h-9 items-center gap-3.5">
    <Skeleton class="size-4 shrink-0 rounded" />
    <Skeleton class="h-4 w-28" />
    <Skeleton class="ml-auto h-3 w-20" />
  </div>
  <div class="space-y-2.5 sm:pl-[1.875rem]">
    <Skeleton class="h-3 w-48 max-w-full" />
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Skeleton class="h-3 w-12" />
      {#each Array.from({ length: 3 }, (_, index) => index) as meter (meter)}
        <Skeleton class="h-3 w-28" />
      {/each}
    </div>
  </div>
</div>
