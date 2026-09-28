<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="flex max-w-full gap-3 overflow-hidden px-4 py-2" aria-hidden="true">
  <Skeleton class="size-8 shrink-0 rounded-full" />
  <div class="flex min-w-0 flex-1 flex-col">
    <div class="flex h-5 items-center gap-2">
      <Skeleton class="h-3.5 w-28" />
      <Skeleton class="h-3 w-12" />
    </div>
    <div class="flex h-6 items-center">
      <Skeleton class="h-3.5 w-3/5 max-w-80" />
    </div>
  </div>
</div>
