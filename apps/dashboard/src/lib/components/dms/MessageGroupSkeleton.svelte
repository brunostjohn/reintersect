<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="flex max-w-full flex-col overflow-hidden">
  <div class="flex max-w-full gap-2 overflow-hidden px-4 pt-2 pb-2">
    <Skeleton class="size-8 flex-shrink-0 rounded-full" />
    <div class="max-w-full flex-1 overflow-hidden">
      <div class="mb-2 flex items-center gap-2">
        <Skeleton class="h-4 w-24" />
        <Skeleton class="h-3 w-12" />
      </div>
      <div class="flex flex-col gap-1">
        <Skeleton class="h-4 w-full max-w-md" />
        <Skeleton class="h-4 w-4/5 max-w-sm" />
        <Skeleton class="h-4 w-3/4 max-w-xs" />
      </div>
    </div>
  </div>
</div>
