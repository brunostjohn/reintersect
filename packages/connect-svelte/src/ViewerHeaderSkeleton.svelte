<script lang="ts">
  import Skeleton from "@reintersect/ui/components/Skeleton";
</script>

<div aria-hidden="true" data-testid="connect-viewer-header-loading">
  <Skeleton
    class="relative aspect-[3_/_1] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-45% after:to-background after:content-[''] sm:aspect-[44_/_9]"
  />
  <div
    class="relative z-10 -mt-[1.6667%] flex min-h-11 items-center gap-3 pl-2 pt-0.5 sm:-mt-[1.0227%] sm:min-h-8 sm:pl-3"
  >
    <Skeleton class="size-7 rounded-[20%]" />
    <Skeleton class="h-5 w-36" />
    <Skeleton class="hidden h-6 w-24 rounded-full sm:block" />
    <Skeleton class="ml-auto mr-3 hidden h-10 w-56 sm:block" />
  </div>
  <div class="flex items-center gap-2 pl-2 pt-3 sm:pl-3">
    <Skeleton class="size-5 rounded-full" />
    <Skeleton class="h-3.5 w-48" />
  </div>
</div>
