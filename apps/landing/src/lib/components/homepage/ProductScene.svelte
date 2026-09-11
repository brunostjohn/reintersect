<script lang="ts">
  import type { ChapterId, ChapterSceneMetrics } from "./types";
  import { browser } from "$app/environment";
  import ProductCanvas from "$lib/components/homepage/product/ProductCanvas.svelte";
  import ChapterFraming from "./ChapterFraming.svelte";
  import { getChapterDuration, getChapterFrame, HERO_STATE } from "./chapter-timeline";
  import StoryCursor from "./StoryCursor.svelte";
  import "./chapter-camera.css";

  interface Props {
    chapter?: ChapterId;
    elapsedMs?: number;
    active?: boolean;
    reducedMotion?: boolean;
    onSceneChange?: (scene: ChapterSceneMetrics) => void;
  }

  const {
    chapter,
    elapsedMs = 0,
    active = false,
    reducedMotion = false,
    onSceneChange,
  }: Props = $props();

  const COMPACT_STAGE_WIDTH = 600;
  const initialCompact = browser && window.matchMedia("(max-width: 599px)").matches;

  let stage = $state<HTMLDivElement>();
  let width = $state<number>();
  let height = $state(0);
  const compact = $derived(width === undefined ? initialCompact : width < COMPACT_STAGE_WIDTH);
  const duration = $derived(chapter ? getChapterDuration(chapter) : 0);
  const frame = $derived(
    chapter
      ? getChapterFrame({ chapter, elapsedMs: reducedMotion ? duration : elapsedMs })
      : undefined,
  );
  const scene = $derived(frame?.state ?? HERO_STATE);

  $effect(() => {
    onSceneChange?.({ durationMs: duration, compact });
  });
</script>

{#snippet replica(mobile: boolean)}
  <div class="chapter-scene-variant" class:chapter-scene-compact={mobile}>
    <ChapterFraming
      state={scene}
      width={width ?? 0}
      {height}
      compact={mobile}
      visible={compact === mobile}
      {reducedMotion}
    >
      <ProductCanvas
        state={scene}
        compact={mobile}
        sourceContext={chapter === "discuss" ? "related" : "citation"}
        active={active && compact === mobile}
        onAction={() => {}}
      />
    </ChapterFraming>
  </div>
{/snippet}

<div
  class="chapter-product-stage"
  data-product-scene={chapter ?? "hero"}
  data-compact={compact}
  data-scene-view={scene.view}
  data-nosnippet
  bind:this={stage}
  bind:clientWidth={width}
  bind:clientHeight={height}
  aria-hidden="true"
>
  {#if !(browser && compact)}
    {@render replica(false)}
  {/if}
  {#if !browser || compact}
    {@render replica(true)}
  {/if}
  {#if frame}
    <StoryCursor
      cursor={frame.cursor}
      {stage}
      {compact}
      {active}
      {reducedMotion}
      geometryRevision={(width ?? 0) + height + (scene.focus.cameraProgress ?? 0)}
    />
  {/if}
</div>
