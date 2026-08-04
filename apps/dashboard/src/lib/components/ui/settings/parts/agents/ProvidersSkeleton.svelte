<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    rows?: number;
  }

  const { rows = 2 }: Props = $props();
</script>

{#each Array.from({ length: rows }, (_, index) => index) as row, index (row)}
  {#if index > 0}
    <div class="border-t border-border/70"></div>
  {/if}
  <div class="flex items-center gap-3.5 px-4 py-4 sm:px-5" data-testid="provider-skeleton-row">
    <Skeleton class="size-4 shrink-0 rounded" />
    <div class="min-w-0 flex-1 space-y-1.5">
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-3 w-36" />
    </div>
    <Skeleton class="hidden h-3 w-40 sm:block" />
    <Skeleton class="size-6 shrink-0 rounded-full" />
  </div>
{/each}
