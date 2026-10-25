<script lang="ts">
  import type { SculptureController } from "$lib/components/homepage/closing-sculpture/types";
  import { onMount } from "svelte";
  import { createOrnamentCapture } from "$lib/analytics/ornament";
  import {
    SCULPTURE_DOTS,
    SCULPTURE_RADIUS_X,
    SCULPTURE_RADIUS_Y,
  } from "$lib/components/homepage/closing-sculpture/geometry";
  import { createClosingSculpture } from "./closing-sculpture";

  interface Props {
    suspended: boolean;
  }

  const { suspended }: Props = $props();

  const id = $props.id();
  let stage = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let controller = $state<SculptureController>();
  let ready = $state(false);

  $effect(() => controller?.setSuspended(suspended));

  onMount(() => {
    if (!(stage && canvas)) return;

    const instance = createClosingSculpture({
      stage,
      canvas,
      interactionRoot: stage.closest("section") ?? stage,
      onReady: () => {
        ready = true;
      },
      onFallback: () => {
        ready = false;
      },
      onEngage: createOrnamentCapture("sculpture"),
    });

    controller = instance;
    return () => instance.destroy();
  });
</script>

<div bind:this={stage} class="closing-sculpture" class:sculpture-ready={ready} aria-hidden="true">
  <svg class="closing-sculpture-fallback" viewBox="-26 -26 394 421" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-edge`} x1="0.12" y1="0" x2="0.83" y2="1">
        <stop stop-color="#f5f2fc" />
        <stop offset="0.22" stop-color="#a6a4b0" />
        <stop offset="0.43" stop-color="#43404e" />
        <stop offset="0.7" stop-color="#211c2c" />
        <stop offset="0.88" stop-color="#9068f7" />
        <stop offset="1" stop-color="#4f3779" />
      </linearGradient>
      <linearGradient id={`${id}-face`} x1="0.16" y1="0" x2="0.73" y2="1">
        <stop stop-color="#95939f" />
        <stop offset="0.28" stop-color="#53505d" />
        <stop offset="0.63" stop-color="#24212c" />
        <stop offset="0.87" stop-color="#141219" />
        <stop offset="1" stop-color="#30203e" />
      </linearGradient>
    </defs>
    {#each SCULPTURE_DOTS as dot (`${dot.x}-${dot.y}`)}
      <ellipse
        cx={dot.x}
        cy={dot.y}
        rx={SCULPTURE_RADIUS_X}
        ry={SCULPTURE_RADIUS_Y}
        fill={`url(#${id}-edge)`}
      />
      <ellipse
        cx={dot.x}
        cy={dot.y - 0.45}
        rx={SCULPTURE_RADIUS_X - 3.1}
        ry={SCULPTURE_RADIUS_Y - 3.1}
        fill={`url(#${id}-face)`}
      />
    {/each}
  </svg>
  <canvas bind:this={canvas} class="closing-sculpture-canvas"></canvas>
</div>

<style>
  .closing-sculpture {
    position: relative;
    min-width: 0;
    pointer-events: none;
    contain: layout paint;
  }
  @media (pointer: coarse) {
    .closing-sculpture {
      pointer-events: auto;
      touch-action: pan-y;
    }
  }
  .closing-sculpture-fallback,
  .closing-sculpture-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transition: opacity 160ms ease-out;
  }
  .closing-sculpture-canvas {
    opacity: 0;
  }
  .sculpture-ready .closing-sculpture-fallback {
    opacity: 0;
  }
  .sculpture-ready .closing-sculpture-canvas {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .closing-sculpture-fallback,
    .closing-sculpture-canvas {
      transition: none;
    }
  }
</style>
