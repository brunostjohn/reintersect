<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="-mx-3 flex items-center gap-3 rounded-xl px-3 py-3 align-middle" aria-hidden="true">
  <Skeleton
    class="size-10 min-h-10 min-w-10 shrink-0 rounded-full xl:size-12 xl:min-h-12 xl:min-w-12"
  />
  <div class="min-w-0 flex-1 space-y-1.5">
    <Skeleton class="h-4 w-48 max-w-full" />
    <Skeleton class="h-4 w-full max-w-md" />
  </div>
</div>
