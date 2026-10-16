<script lang="ts">
  import type { ChartMarker } from "@reintersect/tiptap/isomorphic/blockUiView";

  interface Props {
    marker: ChartMarker;
    x: number;
    y: number;
    size?: number;
    color: string;
    tip?: string;
  }

  const { marker, x, y, size = 7, color, tip }: Props = $props();

  const half = $derived(size / 2);
  const triangle = $derived(
    `${x},${y - size * 0.6} ${x + size * 0.58},${y + size * 0.42} ${x - size * 0.58},${y + size * 0.42}`,
  );
</script>

{#if marker === "circle"}
  <circle
    cx={x}
    cy={y}
    r={half}
    style:fill={color}
    style:stroke="var(--thread-surface, hsl(var(--background)))"
    stroke-width="1.5"
    data-marker="circle"
  >
    {#if tip}
      <title>{tip}</title>
    {/if}
  </circle>
{:else if marker === "square"}
  <rect
    x={x - half}
    y={y - half}
    width={size}
    height={size}
    rx="1"
    style:fill={color}
    style:stroke="var(--thread-surface, hsl(var(--background)))"
    stroke-width="1.5"
    data-marker="square"
  >
    {#if tip}
      <title>{tip}</title>
    {/if}
  </rect>
{:else}
  <polygon
    points={triangle}
    style:fill={color}
    style:stroke="var(--thread-surface, hsl(var(--background)))"
    stroke-width="1.5"
    stroke-linejoin="round"
    data-marker="triangle"
  >
    {#if tip}
      <title>{tip}</title>
    {/if}
  </polygon>
{/if}
