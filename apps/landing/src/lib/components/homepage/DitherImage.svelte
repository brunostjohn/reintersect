<script lang="ts">
  import type {
    DitherImageController,
    DitherImageMotion,
    DitherImageSource,
  } from "$lib/components/homepage/dither/types";
  import type { OrnamentEngagement } from "$lib/components/homepage/feature-types";
  import { onMount } from "svelte";
  import { createDitherImageField } from "$lib/components/homepage/dither/image-field";
  import {
    DITHER_IMAGE_PRESETS,
    type DitherImagePresetName,
  } from "$lib/components/homepage/dither/image-presets";
  import "./dither.css";

  interface Props {
    preset: DitherImagePresetName;
    source: DitherImageSource;
    motion: DitherImageMotion;
    suspended?: boolean;
    class?: string;
    onReady?: () => void;
    onEngage?: (engagement: OrnamentEngagement) => void;
  }

  const {
    preset,
    source,
    motion,
    suspended = false,
    class: className,
    onReady,
    onEngage,
  }: Props = $props();

  let stage = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let controller = $state<DitherImageController>();
  let status = $state<"pending" | "ready" | "fallback">("pending");

  $effect(() => controller?.setSuspended(suspended));

  onMount(() => {
    if (!(stage && canvas)) return;

    const instance = createDitherImageField({
      stage,
      canvas,
      preset: DITHER_IMAGE_PRESETS[preset],
      source,
      motion,
      onReady: () => {
        status = "ready";
        onReady?.();
      },
      onFallback: () => {
        status = "fallback";
      },
      onEngage,
    });
    controller = instance;
    return () => instance.destroy();
  });
</script>

<div
  bind:this={stage}
  class={["dither-image", className]}
  class:dither-ready={status === "ready"}
  class:dither-fallback={status === "fallback"}
  aria-hidden="true"
>
  <canvas bind:this={canvas} class="dither-image-canvas"></canvas>
</div>
