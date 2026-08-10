<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="flex max-w-full gap-2 overflow-hidden px-4 pb-2 pt-2" aria-hidden="true">
  <Skeleton class="size-10 shrink-0 rounded-full" />
  <div class="flex min-w-0 flex-1 flex-col">
    <div class="mb-2 flex h-4 items-center gap-2">
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-3 w-16" />
    </div>
    <div class="flex h-6 items-center">
      <Skeleton class="h-4 w-2/5 max-w-64" />
    </div>
  </div>
</div>
