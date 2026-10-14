<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    count?: number;
    compact?: boolean;
    class?: string;
  }

  const { count = 3, compact = false, class: className }: Props = $props();
</script>

<div
  class={cn("flex flex-col gap-3", className)}
  role="status"
  aria-label={m.notifications_lab_loading()}
>
  {#each Array.from({ length: count }, (_, index) => index) as index (index)}
    <div class="flex flex-col gap-2 rounded-xl border border-border/70 px-3.5 py-3">
      <div class="flex items-center gap-2">
        <Skeleton class="size-4 rounded-full" />
        <Skeleton class="h-3 w-40" />
        <Skeleton class="ms-auto h-3 w-8" />
      </div>
      <Skeleton class="h-4 w-2/3" />
      {#if !compact}
        <Skeleton class="h-3 w-full max-w-md" />
        <div class="flex items-center gap-2 pt-1">
          <Skeleton class="h-7 w-20" />
          <Skeleton class="ms-auto size-7 rounded-full" />
          <Skeleton class="size-7 rounded-full" />
        </div>
      {/if}
    </div>
  {/each}
</div>
