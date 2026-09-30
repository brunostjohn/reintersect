<script lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { computeStageLayout, STAGE_PAGE_SIZE } from "$lib/components/calls/room/stageLayout";
  import ParticipantTile from "./ParticipantTile.svelte";

  interface Props {
    participants: readonly CallParticipantView[];
    pinnedIdentity: string | null;
    localIdentity: string | null;
    page?: number;
    layoutSlack?: number;
    onPin: (identity: string | null) => void;
    class?: string;
  }

  let {
    participants,
    pinnedIdentity,
    localIdentity,
    page = $bindable(0),
    layoutSlack = 0,
    onPin,
    class: className,
  }: Props = $props();

  const GAP_PX = 8;
  const PAGER_PX = 40;

  let width = $state(0);
  let height = $state(0);

  const paged = $derived(participants.length > STAGE_PAGE_SIZE);
  const layout = $derived(
    computeStageLayout({
      participants,
      screenShare: null,
      pinnedIdentity,
      localIdentity,
      page,
      viewport: {
        width: Math.max(width + layoutSlack, 0),
        height: Math.max(height - (paged ? PAGER_PX : 0), 0),
      },
    }),
  );
  const tileStyle = $derived(
    `width: min(calc((100cqw - ${(layout.cols - 1) * GAP_PX + 1}px) / ${layout.cols}), calc((100cqh - ${(layout.rows - 1) * GAP_PX + 1}px) / ${layout.rows} * 16 / 9))`,
  );
</script>

<div
  class={cn("flex size-full min-h-0 flex-col", className)}
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <div
    class="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center gap-2 [container-type:size]"
  >
    {#each layout.tiles as participant (participant.identity)}
      <ParticipantTile
        {participant}
        pinned={participant.identity === pinnedIdentity}
        {onPin}
        style={tileStyle}
      />
    {/each}
  </div>

  {#if layout.pageCount > 1}
    <div class="flex h-10 shrink-0 items-center justify-center gap-1 text-xs text-muted-foreground">
      <Button
        variant="ghost"
        size="icon"
        class="size-7 rounded-full"
        aria-label={m.calls_stage_grid_previous_page()}
        disabled={layout.page === 0}
        onclick={() => (page = layout.page - 1)}
      >
        <ChevronLeft />
      </Button>

      <span class="min-w-10 text-center tabular-nums">{layout.page + 1} / {layout.pageCount}</span>

      <Button
        variant="ghost"
        size="icon"
        class="size-7 rounded-full"
        aria-label={m.calls_stage_grid_next_page()}
        disabled={layout.page >= layout.pageCount - 1}
        onclick={() => (page = layout.page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  {/if}
</div>
