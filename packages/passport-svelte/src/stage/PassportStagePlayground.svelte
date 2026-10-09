<script lang="ts">
  import type { RendererStats } from "#render/frame.ts";
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { mode } from "mode-watcher";
  import { onMount, untrack } from "svelte";
  import MapControls from "#map/MapControls.svelte";
  import MapFocusCard from "#map/MapFocusCard.svelte";
  import { PASSPORT_THEMES } from "#render/theme.ts";
  import { passportVoice } from "#voice.ts";
  import PassportStoryFrame from "./PassportStoryFrame.svelte";
  import { PassportStageController } from "./stageController";

  interface Props {
    scene: PassportScene;
    theme?: PassportTheme;
  }

  const { scene, theme }: Props = $props();

  const STATS_INTERVAL_MS = 500;
  const activeTheme = $derived(theme ?? mode.current ?? "light");
  const stage = untrack(
    () =>
      new PassportStageController({
        scene,
        countLine: passportVoice("app", scene.bearer.firstName).countLine,
        source: "direct",
        capture: () => undefined,
        initialMode: "map",
        reducedMotion: () => false,
        theme: () => activeTheme,
      }),
  );

  let stats = $state.raw<RendererStats | null>(null);

  onMount(() => {
    const timer = setInterval(() => {
      stats = stage.stats();
    }, STATS_INTERVAL_MS);

    return () => clearInterval(timer);
  });

  $effect(() => {
    void activeTheme;

    stage.redraw();
  });
</script>

<PassportStoryFrame>
  <div
    class="fixed inset-0 overflow-hidden"
    style:background-color={PASSPORT_THEMES[activeTheme].ground}
  >
    <canvas class="absolute inset-0 block size-full" {@attach stage.canvas}></canvas>

    {#if stage.mode === "map" && stage.mapReady}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="absolute inset-0 outline-none"
        role="application"
        tabindex="0"
        aria-label={m.passport_map_label()}
        {@attach stage.map.surface}
      ></div>

      <MapFocusCard
        scene={stage.scene}
        index={stage.map.focus.index}
        onClear={() => stage.map.clearFocus()}
        onSelect={(index) => stage.map.focusNode(index, "card")}
      />

      <MapControls
        canZoomIn={stage.map.canZoomIn}
        canZoomOut={stage.map.canZoomOut}
        canFit={stage.map.canFit}
        onZoomIn={() => stage.map.zoomIn()}
        onZoomOut={() => stage.map.zoomOut()}
        onFit={() => stage.map.showAll()}
      />
    {/if}

    <p
      class="absolute left-4 top-4 rounded-full bg-black/75 px-3 py-1 font-mono text-xs text-white tabular-nums"
    >
      {stats === null ? "–" : `${stats.frameMs.toFixed(1)} ms · ${stats.dpr}x`}
    </p>
  </div>
</PassportStoryFrame>
