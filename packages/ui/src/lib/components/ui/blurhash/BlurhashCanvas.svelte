<script lang="ts">
  import { useBlurhash } from "#lib/hooks/useBlurhash.svelte.js";

  interface Props {
    hash?: string;
    show?: boolean;
    width: number;
    height: number;
    class?: string;
    style?: string;
  }

  const { hash, show = false, width, height, class: className = "", style = "" }: Props = $props();

  let canvasRef = $state<HTMLCanvasElement | undefined>();

  useBlurhash(() => ({
    canvas: show ? canvasRef : undefined,
    hash: hash ?? undefined,
    width,
    height,
  }));
</script>

{#if show}
  <canvas bind:this={canvasRef} class={className} {style}> </canvas>
{/if}
