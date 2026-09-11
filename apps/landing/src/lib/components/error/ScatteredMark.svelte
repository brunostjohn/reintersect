<script lang="ts">
  import {
    SCULPTURE_DOTS,
    SCULPTURE_RADIUS_X,
    SCULPTURE_RADIUS_Y,
  } from "$lib/components/homepage/closing-sculpture/geometry";
  import { SCATTER_OFFSETS, SCATTER_SETTLE_MS, SCATTER_STAGGER_MS } from "./scatter";

  interface Props {
    assembled: boolean;
  }

  const { assembled }: Props = $props();

  const id = $props.id();
  const pebbles = SCULPTURE_DOTS.map((dot, index) => ({
    ...dot,
    ...SCATTER_OFFSETS[index],
    index,
  }));
</script>

<svg
  class="scattered-mark"
  viewBox="-26 -26 394 421"
  fill="none"
  aria-hidden="true"
  focusable="false"
  data-assembled={assembled ? "true" : "false"}
  style:--scatter-settle-ms={`${SCATTER_SETTLE_MS}ms`}
  style:--scatter-stagger-ms={`${SCATTER_STAGGER_MS}ms`}
>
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
  {#each pebbles as pebble (pebble.index)}
    <g
      class="scattered-pebble"
      style:--dx={`${pebble.dx}px`}
      style:--dy={`${pebble.dy}px`}
      style:--r={`${pebble.rotate}deg`}
      style:--i={pebble.index}
    >
      <ellipse
        cx={pebble.x}
        cy={pebble.y}
        rx={SCULPTURE_RADIUS_X}
        ry={SCULPTURE_RADIUS_Y}
        fill={`url(#${id}-edge)`}
      />
      <ellipse
        cx={pebble.x}
        cy={pebble.y - 0.45}
        rx={SCULPTURE_RADIUS_X - 3.1}
        ry={SCULPTURE_RADIUS_Y - 3.1}
        fill={`url(#${id}-face)`}
      />
    </g>
  {/each}
</svg>

<style>
  .scattered-mark {
    display: block;
    width: 100%;
    height: 100%;
  }
  .scattered-pebble {
    transform-box: fill-box;
    transform-origin: center;
    transform: translate(var(--dx), var(--dy)) rotate(var(--r));
    transition: transform var(--scatter-settle-ms, 1600ms) cubic-bezier(0.33, 1, 0.68, 1)
      calc(var(--i, 0) * var(--scatter-stagger-ms, 24ms));
  }
  [data-assembled="true"] .scattered-pebble {
    transform: translate(0px, 0px) rotate(0deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .scattered-pebble {
      transition: none;
    }
  }
</style>
