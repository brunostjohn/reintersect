<script lang="ts">
  import { Separator, Skeleton } from "@reintersect/ui";
</script>

<div class="relative mx-auto w-full max-w-screen-2xl p-4 pb-4 sm:p-6 lg:p-8 lg:pb-4">
  <div
    class="relative aspect-[3_/_1] h-fit w-full animate-pulse overflow-hidden rounded-lg bg-muted after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:to-background after:content-[''] sm:aspect-[44_/_9]"
  ></div>

  <div class="relative -top-8 mx-2 sm:-top-12 sm:mx-6">
    <Skeleton class="mb-2 size-16 sm:size-20" />
    <div class="flex items-center gap-2"><Skeleton class="h-8 w-48 sm:h-10 sm:w-64" /></div>
  </div>
  <div class="relative -top-8 mt-4 flex w-full gap-4 sm:-top-12 sm:mt-6">
    <div class="min-w-0 flex-1 xl:w-[70%] xl:flex-none">
      <div class="w-full rounded-xl border p-4 transition-all">
        <div class="flex gap-2">
          <Skeleton class="size-10 rounded-full" />
          <Skeleton class="h-10 w-full rounded-full" />
        </div>
      </div>
    </div>
    <Separator orientation="vertical" class="hidden xl:block" />
    <div class="hidden w-[30%] xl:block">
      <p class="mb-3 text-xs font-semibold uppercase text-muted-foreground">Members</p>
      <ul class="mb-6 flex w-full flex-col gap-2">
        <li class="align-center flex flex-row items-center gap-2">
          <Skeleton class="h-4 w-4 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
        <li class="align-center flex flex-row items-center gap-2">
          <Skeleton class="h-4 w-4 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
        <li class="align-center flex flex-row items-center gap-2">
          <Skeleton class="h-4 w-4 rounded-full" />
          <Skeleton class="h-3 w-32" />
        </li>
      </ul>
    </div>
  </div>
</div>
