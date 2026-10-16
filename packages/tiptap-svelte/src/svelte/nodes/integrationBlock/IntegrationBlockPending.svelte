<script lang="ts">
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import { syncShimmerPhase } from "@reintersect/ui/attachments";
  import BlockFrame from "#svelte/nodes/blockUi/frame/block/BlockFrame.svelte";
  import Header from "#svelte/nodes/blockUi/frame/header/Header.svelte";
  import HeaderPart from "#svelte/nodes/blockUi/frame/header/HeaderPart.svelte";
  import { provideBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { markOffscreen } from "#svelte/nodes/blockUi/frame/offscreen.ts";

  interface Props {
    title: string;
    app: BlockUiAttribution;
  }

  const { title, app }: Props = $props();

  provideBlockUiFrame(() => ({ attribution: app }));
</script>

<div data-integration-block-pending aria-busy="true" class="min-w-0">
  <BlockFrame label={title}>
    <Header>
      <HeaderPart part="title">
        <span class="pending-title" {@attach syncShimmerPhase} {@attach markOffscreen}
          >{title}</span
        >
      </HeaderPart>
    </Header>
  </BlockFrame>
</div>

<style>
  .pending-title {
    --_spread: calc(3ch + 40px);
    --_travel: 520px;
    --_fade: var(--thread-surface, hsl(var(--background)));
    position: relative;
    display: block;
    overflow: clip;
  }

  .pending-title::after {
    content: "";
    position: absolute;
    inset-block: 0;
    left: 0;
    width: calc(100% + var(--_travel));
    pointer-events: none;
    background-image: linear-gradient(
      110deg,
      transparent calc(50% - var(--_spread)),
      color-mix(in srgb, var(--_fade) 40%, transparent) calc(50% - var(--_spread) * 0.5),
      color-mix(in srgb, var(--_fade) 80%, transparent) 50%,
      color-mix(in srgb, var(--_fade) 40%, transparent) calc(50% + var(--_spread) * 0.5),
      transparent calc(50% + var(--_spread))
    );
    background-repeat: repeat-x;
    background-size: var(--_travel) 100%;
    animation: tw-shimmer-slide 2s linear var(--shimmer-delay, 0ms) infinite;
  }

  :global([dir="rtl"]) .pending-title::after {
    animation-direction: reverse;
  }

  .pending-title:global([data-offscreen])::after,
  :global(.dark) .pending-title::after {
    content: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .pending-title::after {
      content: none;
    }
  }
</style>
