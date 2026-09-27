<script lang="ts">
  import type { QuoteVideoSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import StaticVideoMoment from "#svelte/nodes/videoMoment/StaticVideoMoment.svelte";
  import VideoMomentChip from "#svelte/nodes/videoMoment/VideoMomentChip.svelte";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteVideoSource;
    interactive: boolean;
  }

  const CHIP_CLASS = "h-5 translate-y-0";

  const { source, interactive, ...chrome }: Props = $props();
</script>

{#snippet footer()}
  <span class="min-w-0 truncate">{m.editor_quote_video_caption()}</span>
  {#if interactive}
    <VideoMomentChip
      assetId={source.id}
      timeMs={source.timeMs}
      label={source.label}
      class={CHIP_CLASS}
    />
  {:else}
    <StaticVideoMoment
      assetId={source.id}
      timeMs={source.timeMs}
      label={source.label}
      class={CHIP_CLASS}
    />
  {/if}
{/snippet}

<QuoteFrame {footer} {...chrome} />
