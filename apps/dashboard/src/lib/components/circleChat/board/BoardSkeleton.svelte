<script module lang="ts">
  const LANE_CARDS = [3, 2, 2, 1, 2, 1] as const;

  const PHONE_CARDS = 3;

  const PICKER_CHIPS = 4;
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    phone?: boolean;
  }

  const { phone = false }: Props = $props();
</script>

{#snippet cardSkeleton(index: number)}
  <div
    class="flex flex-col gap-2 rounded-lg border border-border bg-background p-2.5 shadow-sm dark:bg-muted/70 dark:shadow-none"
  >
    <div class="flex items-center gap-1.5">
      <Skeleton class="size-3.5 rounded-sm" />
      <Skeleton class={index % 2 === 0 ? "h-3.5 w-40" : "h-3.5 w-32"} />
    </div>
    <Skeleton class="h-3 w-full" />
    <Skeleton class="h-3 w-3/4" />
    <div class="flex items-center justify-end gap-2 pt-0.5">
      <Skeleton class="size-4 rounded-full" />
      <Skeleton class="h-3 w-6" />
    </div>
  </div>
{/snippet}

<div
  role="status"
  aria-busy="true"
  aria-label={m.circle_chat_views_board_loading()}
  class="h-full min-h-0"
  data-board-skeleton=""
>
  {#if phone}
    <div class="flex gap-1 px-3 py-2">
      {#each Array.from({ length: PICKER_CHIPS }, (_, index) => index) as chip (chip)}
        <Skeleton class="h-9 w-24 shrink-0 rounded-full" />
      {/each}
    </div>
    <div class="flex flex-col gap-1.5 px-3 pt-1">
      {#each Array.from({ length: PHONE_CARDS }, (_, index) => index) as index (index)}
        {@render cardSkeleton(index)}
      {/each}
    </div>
  {:else}
    <div class="flex h-full min-h-0 gap-5 overflow-hidden px-4 pb-4 pt-3">
      {#each LANE_CARDS as count, lane (lane)}
        <div
          class="flex h-full w-[17rem] shrink-0 flex-col rounded-xl border border-border bg-card"
        >
          <div class="flex h-9 items-center gap-1.5 px-3">
            <Skeleton class="size-3.5 rounded-full" />
            <Skeleton class="h-3.5 w-20" />
          </div>
          <div class="flex flex-col gap-1.5 px-1.5">
            {#each Array.from({ length: count }, (_, index) => index) as index (index)}
              {@render cardSkeleton(index + lane)}
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
