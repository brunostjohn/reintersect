<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
</script>

<div class="flex items-center gap-3 py-3 align-middle">
  <Skeleton class="size-12 min-h-12 min-w-12 shrink-0 rounded-full" />
  <div class="min-w-0 flex-1 space-y-2">
    <Skeleton class="h-5 w-48 max-w-full" />
    <Skeleton class="h-4 w-full max-w-md" />
  </div>
</div>
