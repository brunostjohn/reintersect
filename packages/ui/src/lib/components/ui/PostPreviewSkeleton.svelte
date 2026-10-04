<script lang="ts">
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
</script>

<div class="py-2" aria-hidden="true">
  <div class="overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%]">
    <div class="mb-4 flex items-center gap-2 p-4 pb-0 sm:p-6 sm:pb-0">
      <Skeleton class="size-9 shrink-0 rounded-full sm:size-10" />
      <div class="flex min-w-0 flex-col gap-1">
        <Skeleton class="h-4 w-40" />
        <Skeleton class="h-3 w-24" />
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <Skeleton class="hidden h-4 w-28 sm:block" />
        <Skeleton class="size-7 rounded-full" />
      </div>
    </div>

    <div class="mb-2 px-4 sm:px-6">
      <Skeleton class="h-7 w-3/4 sm:h-8" />
    </div>

    <div class="max-h-[150px] overflow-hidden px-4 sm:px-6">
      <Skeleton class="h-4 w-full" />
      <Skeleton class="mt-3 h-4 w-11/12" />
      <Skeleton class="mt-3 h-4 w-9/12" />
    </div>

    <div class="mb-6 mt-6 flex flex-wrap items-center gap-2 px-4 sm:px-6">
      <Skeleton class="size-10 rounded-full md:size-8" />
    </div>
  </div>
</div>
