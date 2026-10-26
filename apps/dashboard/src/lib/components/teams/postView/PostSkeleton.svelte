<script lang="ts">
  import { Separator, Skeleton } from "@reintersect/ui";
</script>

<!-- <SkeletonContext group="messageBoardPostView" timeToShowMs={1000}> -->
<div data-post-skeleton="">
  <!-- Header skeleton -->
  <div class="sticky top-0 z-10">
    <div class="relative h-full w-full p-4 sm:px-6 lg:px-8">
      <div class="relative z-30 mx-auto max-w-screen-xl"><Skeleton class="h-6 w-64" /></div>
    </div>
  </div>

  <!-- Main content skeleton -->
  <div class="mx-auto flex max-w-screen-xl flex-col gap-6 p-4 pt-4 sm:p-6 sm:pt-4 lg:p-8 lg:pt-4">
    <!-- Author and timestamp row -->
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <Skeleton class="size-8 rounded-full" />
        <Skeleton class="h-5 w-32" />
      </div>
      <div class="ml-auto flex items-center gap-2">
        <Skeleton class="h-4 w-20" />
        <Skeleton class="size-8 rounded-full" />
      </div>
    </div>

    <!-- Title skeleton -->
    <Skeleton class="h-10 w-3/4" />

    <!-- Content skeleton -->
    <div class="flex flex-col gap-3">
      <Skeleton class="h-4 w-full" />
      <Skeleton class="h-4 w-full" />
      <Skeleton class="h-4 w-5/6" />
      <Skeleton class="h-4 w-full" />
      <Skeleton class="h-4 w-4/5" />
    </div>

    <!-- Reactions and actions skeleton -->
    <div class="flex flex-wrap items-center gap-2">
      <Skeleton class="h-8 w-16 rounded-full" />
      <Skeleton class="h-8 w-16 rounded-full" />
      <Skeleton class="h-8 w-8 rounded-full" />
    </div>

    <Separator />

    <!-- Replies section skeleton -->
    <div class="flex flex-col gap-6">
      <div class="-mb-2 flex items-center gap-3">
        <Skeleton class="h-6 w-20" />
        <Skeleton class="h-5 w-16" />
        <Skeleton class="ml-auto h-8 w-24" />
      </div>

      <!-- Reply skeletons -->
      {#each Array(2) as _, i (i)}
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <Skeleton class="size-8 rounded-full" />
            <Skeleton class="h-4 w-24" />
            <Skeleton class="ml-auto h-3 w-16" />
          </div>
          <div class="ml-10 flex flex-col gap-2">
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-4/5" />
          </div>
        </div>
      {/each}
    </div>

    <!-- Create reply skeleton -->
    <div class="flex flex-col gap-2 rounded-lg border bg-muted/50 p-4">
      <Skeleton class="h-20 w-full rounded" />
      <div class="ml-auto"><Skeleton class="h-8 w-16" /></div>
    </div>
  </div>
</div>
<!-- </SkeletonContext> -->
