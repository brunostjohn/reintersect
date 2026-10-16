<script lang="ts">
  import type { ChartPattern } from "@reintersect/tiptap/isomorphic/blockUiView";

  interface Props {
    id: string;
    pattern: Exclude<ChartPattern, "solid">;
    color: string;
  }

  const { id, pattern, color }: Props = $props();
</script>

{#if pattern === "hatch"}
  <pattern
    {id}
    width="6"
    height="6"
    patternUnits="userSpaceOnUse"
    patternTransform="rotate(45)"
    data-pattern="hatch"
  >
    <rect width="6" height="6" style:fill={color} fill-opacity="0.3" />
    <line x1="1.5" y1="0" x2="1.5" y2="6" style:stroke={color} stroke-width="3" />
  </pattern>
{:else}
  <pattern {id} width="5" height="5" patternUnits="userSpaceOnUse" data-pattern="dots">
    <rect width="5" height="5" style:fill={color} fill-opacity="0.3" />
    <circle cx="2.5" cy="2.5" r="1.4" style:fill={color} />
  </pattern>
{/if}
