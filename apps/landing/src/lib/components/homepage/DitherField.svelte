<script lang="ts">
  import type { DitherController, DitherFind } from "$lib/components/homepage/dither/types";
  import { onMount } from "svelte";
  import {
    DITHER_PRESETS,
    type DitherPresetName,
    inkToCss,
  } from "$lib/components/homepage/dither/presets";
  import { STANDIN_LAYERS } from "$lib/components/homepage/dither/standin";
  import { createDitherField } from "./dither";
  import "./dither.css";

  interface Props {
    preset: DitherPresetName;
    avoid?: string;
    lit?: boolean;
    suspended?: boolean;
    order?: number;
    find?: DitherFind | null;
    standin?: boolean;
    class?: string;
  }

  const {
    preset,
    avoid = "",
    lit = true,
    suspended = false,
    order = 1,
    find = null,
    standin = false,
    class: className,
  }: Props = $props();

  const look = $derived(DITHER_PRESETS[preset]);
  let stage = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let controller = $state<DitherController>();
  let status = $state<"pending" | "ready" | "fallback">("pending");

  $effect(() => controller?.setLit(lit));
  $effect(() => controller?.setSuspended(suspended));
  $effect(() => controller?.setOrder(order));
  $effect(() => controller?.setFind(find));

  onMount(() => {
    if (standin) {
      status = "fallback";
      return;
    }
    if (!(stage && canvas)) return;

    const instance = createDitherField({
      stage,
      canvas,
      preset: DITHER_PRESETS[preset],
      avoid,
      onReady: () => {
        status = "ready";
      },
      onFallback: () => {
        status = "fallback";
      },
    });

    instance.setLit(lit);
    instance.setOrder(order);
    instance.setFind(find);
    controller = instance;
    return () => instance.destroy();
  });
</script>

<div
  bind:this={stage}
  class={["dither-field", className]}
  class:dither-ready={status === "ready"}
  class:dither-fallback={status === "fallback"}
  class:dither-lit={lit}
  style:--dither-ink-deep={inkToCss(look.inkDeep)}
  style:--dither-ink-bright={inkToCss(look.inkBright)}
  style:--dither-idle={look.idle}
  aria-hidden="true"
>
  <div class="dither-field-fallback">
    {#each STANDIN_LAYERS as layer (`${layer.ink}-${layer.level}`)}
      <div
        class="dither-field-layer"
        data-ink={layer.ink}
        data-level={layer.level}
        style:--dither-ring={`${layer.radius}%`}
      ></div>
    {/each}
  </div>
  <canvas bind:this={canvas} class="dither-field-canvas"></canvas>
</div>
