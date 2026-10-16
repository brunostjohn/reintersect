<script module lang="ts">
  const NEAR_VIEWPORT_MARGIN = "1200px 0px";
  const ESTIMATED_BLOCKS_HEIGHT = 720;
</script>

<script lang="ts">
  import type { FuzzedBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import type { Attachment } from "svelte/attachments";
  import FlagIcon from "@lucide/svelte/icons/flag";
  import { Toggle } from "@reintersect/ui";
  import FuzzStoryBlock from "./FuzzStoryBlock.svelte";
  import { REVIEW_WIDTHS } from "./storyFuzz.ts";

  interface Props {
    rowKey: string;
    block: FuzzedBlock;
    flagged: boolean;
    controlClass: string;
    onFlag: (flagged: boolean) => void;
  }

  const { rowKey, block, flagged, controlClass, onFlag }: Props = $props();

  let near = $state(false);
  let blocksHeight = $state(ESTIMATED_BLOCKS_HEIGHT);

  const trackNearViewport: Attachment<HTMLElement> = (element) => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) near = entry.isIntersecting;
      },
      { rootMargin: NEAR_VIEWPORT_MARGIN },
    );

    observer.observe(element);

    return () => observer.disconnect();
  };
</script>

<li
  data-fuzz-row={rowKey}
  data-fuzz-near={near}
  class="flex flex-col gap-3 border-t border-border/60 px-4 py-5 first:border-t-0"
  {@attach trackNearViewport}
>
  <div class="flex items-center gap-3">
    <p class="m-0 font-mono text-xs tabular-nums text-muted-foreground">
      {block.mode}
      · {block.seed} · {block.profile}
    </p>
    <Toggle
      variant="outline"
      size="sm"
      class={controlClass}
      pressed={flagged}
      onPressedChange={onFlag}
      aria-label="Flag {rowKey}"
    >
      <FlagIcon aria-hidden="true" />
      Flag
    </Toggle>
  </div>
  {#if near}
    <div class="flex flex-wrap items-start gap-6" bind:offsetHeight={blocksHeight}>
      {#each REVIEW_WIDTHS as width (width)}
        <FuzzStoryBlock {block} {width} />
      {/each}
    </div>
  {:else}
    <div aria-hidden="true" style:height="{blocksHeight}px"></div>
  {/if}
</li>
