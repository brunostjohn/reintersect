<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    ariaLabel: string;
    circleSlug?: string;
    label: string;
    onclick: () => void;
  }

  const { ariaLabel, circleSlug, label, onclick }: Props = $props();

  const circleQuery = useZeroQuery(() =>
    circleSlug ? queries.circles.findBySlug({ teamSlug: circleSlug }) : undefined,
  );
</script>

<button
  type="button"
  {onclick}
  class="inline-flex h-10 min-w-0 max-w-full items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  aria-label={ariaLabel}
>
  <ChevronLeft class="size-4 shrink-0" />
  {#if circleSlug}
    {#if circleQuery.current}
      <span class="shrink-0 leading-none" aria-hidden="true">{circleQuery.current.emoji}</span>
      <span class="truncate">{circleQuery.current.name}</span>
    {:else if circleQuery.loading}
      <span class="flex min-w-0 items-center gap-1.5" aria-hidden="true">
        <Skeleton class="size-4 shrink-0 rounded" />
        <Skeleton class="h-4 w-24 max-w-[45vw] rounded" />
      </span>
    {:else}
      <span class="truncate">{label}</span>
    {/if}
  {:else}
    <span>{label}</span>
  {/if}
</button>
