<script lang="ts">
  import Skeleton from "@reintersect/ui/components/Skeleton";
</script>

<div class="space-y-3 px-4 py-3.5" aria-busy="true" data-reference-block-state="loading">
  <div class="flex items-center gap-2">
    <Skeleton class="size-4 rounded-[3px]" />
    <Skeleton class="h-3 w-24" />
  </div>
  <div class="space-y-2">
    <Skeleton class="h-3.5 w-3/4" />
    <Skeleton class="h-3 w-1/2" />
  </div>
</div>
