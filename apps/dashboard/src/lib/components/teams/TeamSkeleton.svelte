<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="relative mx-auto w-full max-w-screen-xl p-4 pb-4 sm:p-6 lg:p-8 lg:pb-4 desktop:pt-4">
  <div
    class="relative aspect-[3_/_1] h-fit w-full animate-pulse overflow-hidden rounded-lg bg-muted after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-45% after:to-background after:content-[''] sm:aspect-[44_/_9]"
  ></div>

  <div
    class="relative z-10 -mt-[1.6667%] flex min-h-11 items-end gap-3 pl-2 pt-0.5 sm:-mt-[1.0227%] sm:min-h-8 sm:pl-3"
  >
    <Skeleton class="size-7 rounded" />
    <Skeleton class="h-5 w-36" />
    <Skeleton class="hidden h-3.5 w-52 sm:block" />
    <div class="ml-auto mr-2 flex gap-1 sm:mr-3">
      <Skeleton class="size-11 sm:size-8" />
      <Skeleton class="size-11 sm:size-8" />
    </div>
  </div>

  <div class="pt-7 xl:grid xl:grid-cols-[minmax(0,1fr)_260px] xl:gap-11 xl:items-start">
    <div class="min-w-0 xl:col-start-1 xl:row-start-1">
      <div class="w-full rounded-xl border p-4 transition-all">
        <div class="flex gap-2">
          <Skeleton class="size-10 rounded-full" />
          <Skeleton class="h-10 w-full rounded-full" />
        </div>
      </div>
    </div>
    <div class="hidden xl:col-start-2 xl:row-start-1 xl:block">
      <Skeleton class="mb-3 h-3 w-20" />
      <ul class="flex w-full flex-col gap-1">
        <li class="flex items-center gap-2.5 px-1 py-1">
          <Skeleton class="size-6 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
        <li class="flex items-center gap-2.5 px-1 py-1">
          <Skeleton class="size-6 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
        <li class="flex items-center gap-2.5 px-1 py-1">
          <Skeleton class="size-6 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
      </ul>
    </div>
  </div>
</div>
