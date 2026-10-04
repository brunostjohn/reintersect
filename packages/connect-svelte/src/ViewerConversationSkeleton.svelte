<script lang="ts">
  import Separator from "@reintersect/ui/components/Separator";
  import Skeleton from "@reintersect/ui/components/Skeleton";

  const THREADS = [0, 1];
</script>

<div class="flex flex-col gap-6" aria-busy="true" data-testid="connect-viewer-conversation-loading">
  <div class="flex items-center gap-2">
    <Skeleton class="size-8 rounded-full" />
    <Skeleton class="h-4 w-32" />
    <Skeleton class="h-3.5 w-16" />
  </div>
  <Skeleton class="h-9 w-3/4" />
  <div class="flex flex-col gap-3">
    <Skeleton class="h-4 w-full" />
    <Skeleton class="h-4 w-full" />
    <Skeleton class="h-4 w-5/6" />
    <Skeleton class="h-4 w-2/3" />
  </div>
  <Separator />
  <Skeleton class="h-6 w-24" />
  {#each THREADS as thread (thread)}
    <div class="flex flex-col gap-3 rounded-3xl border border-border bg-muted/50 p-4">
      <div class="flex items-center gap-2">
        <Skeleton class="size-6 rounded-full" />
        <Skeleton class="h-3.5 w-28" />
      </div>
      <Skeleton class="h-4 w-11/12" />
      <Skeleton class="h-4 w-2/3" />
    </div>
  {/each}
</div>
