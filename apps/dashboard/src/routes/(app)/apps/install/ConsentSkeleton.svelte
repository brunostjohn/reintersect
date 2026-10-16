<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
</script>

{#snippet panel()}
  <div class="flex flex-col gap-3 rounded-xl border bg-background p-4">
    <Skeleton class="h-4 w-32" />
    <Skeleton class="h-3.5 w-full" />
    <Skeleton class="h-3.5 w-5/6" />
    <Skeleton class="h-3.5 w-2/3" />
  </div>
{/snippet}

<section class="flex flex-col gap-8" aria-busy="true" aria-label={m.apps_install_loading()}>
  <div class="flex flex-col gap-6">
    <div class="flex items-center gap-2">
      <Skeleton class="size-14 rounded-[20%]" />
      <Skeleton class="h-px w-12" />
      <Skeleton class="size-14 rounded-[20%]" />
    </div>
    <div class="flex flex-col gap-2">
      <Skeleton class="h-7 w-full max-w-md" />
      <Skeleton class="h-4 w-48" />
    </div>
  </div>
  <div class="flex flex-col gap-3">
    <Skeleton class="h-4 w-40" />
    <div class="flex flex-col gap-1 rounded-2xl bg-muted/50 p-1">
      {@render panel()}
      {@render panel()}
    </div>
  </div>
  <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <Skeleton class="h-10 w-full rounded-md sm:w-24" />
    <Skeleton class="h-10 w-full rounded-md sm:w-36" />
  </div>
</section>
