<script lang="ts">
  import type { SculptureController } from "$lib/components/homepage/closing-sculpture/types";
  import { onMount } from "svelte";
  import { createClosingSculpture } from "$lib/components/homepage/closing-sculpture";
  import ScatteredMark from "./ScatteredMark.svelte";
  import { SCATTER_SCENE } from "./scatter";

  interface Props {
    assembled: boolean;
  }

  const { assembled }: Props = $props();

  let stage = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let controller = $state<SculptureController>();
  let ready = $state(false);

  $effect(() => {
    if (assembled) controller?.assemble();
  });

  onMount(() => {
    if (!(stage && canvas)) return;

    const instance = createClosingSculpture({
      stage,
      canvas,
      interactionRoot: stage.closest("main") ?? stage,
      holdAssembly: true,
      scatter: SCATTER_SCENE,
      onReady: () => {
        ready = true;
      },
      onFallback: () => {
        ready = false;
      },
    });

    controller = instance;
    return () => instance.destroy();
  });
</script>

<div bind:this={stage} class="error-mark" class:error-mark-ready={ready} aria-hidden="true">
  <div class="error-mark-fallback"><ScatteredMark {assembled} /></div>
  <canvas bind:this={canvas} class="error-mark-canvas"></canvas>
</div>
