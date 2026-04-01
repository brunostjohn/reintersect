<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="my-4 overflow-hidden rounded-xl border border-muted-foreground border-opacity-[20%]">
  <div class="mb-4 flex items-center gap-2 p-6 pb-0">
    <Skeleton class="size-10 shrink-0 rounded-full" />
    <div class="flex flex-1 flex-col gap-2">
      <Skeleton class="h-4 w-32" />
      <Skeleton class="h-3 w-24" />
    </div>
    <div class="ml-auto flex items-center gap-2">
      <Skeleton class="h-4 w-16" />
      <Skeleton class="size-6 rounded" />
    </div>
  </div>

  <div class="mb-2 px-6">
    <Skeleton class="mb-2 h-8 w-3/4" />
    <Skeleton class="h-4 w-full" />
    <Skeleton class="mt-2 h-4 w-5/6" />
    <Skeleton class="mt-2 h-4 w-4/5" />
  </div>

  <div class="max-h-[150px] px-6">
    <Skeleton class="h-4 w-full" />
    <Skeleton class="mt-2 h-4 w-full" />
    <Skeleton class="mt-2 h-4 w-11/12" />
    <Skeleton class="mt-2 h-4 w-10/12" />
  </div>

  <div class="relative flex flex-wrap items-center gap-2 px-6 pb-6 pt-4">
    <Skeleton class="h-8 w-20 rounded-md" />
    <Skeleton class="h-8 w-24 rounded-md" />
    <Skeleton class="h-8 w-16 rounded-md" />
  </div>
</div>
