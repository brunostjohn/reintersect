<script lang="ts" generics="TState">
  import type { Snippet } from "svelte";
  import type { DitherPresetName } from "$lib/components/homepage/dither/presets";
  import type {
    SceneCanvasProps,
    SceneCoordinator,
    SceneTimeline,
  } from "$lib/components/scenes/types";
  import type { CameraReport, CameraView } from "./types";
  import { onMount } from "svelte";
  import { browser } from "$app/environment";
  import DitherField from "$lib/components/homepage/DitherField.svelte";
  import { CANVAS_HEIGHT, CANVAS_WIDTH, COMPACT_FRAME_WIDTH } from "./camera";
  import SceneCamera from "./SceneCamera.svelte";
  import SceneControls from "./SceneControls.svelte";
  import StoryCursor from "./StoryCursor.svelte";
  import { ScenePlayer } from "./scene-player.svelte";
  import "./scene.css";

  interface Props {
    timeline: SceneTimeline<TState>;
    coordinator: SceneCoordinator | undefined;
    canvas: Snippet<[SceneCanvasProps<TState>]>;
    preset: DitherPresetName;
    avoid: string;
    label: string;
    narration: string;
    minVisibility?: number;
    canvasHeight?: number;
    onFinished?: () => void;
  }

  const {
    timeline,
    coordinator,
    canvas,
    preset,
    avoid,
    label,
    narration,
    minVisibility,
    canvasHeight = CANVAS_HEIGHT,
    onFinished,
  }: Props = $props();

  const initialCompact =
    browser && window.matchMedia(`(max-width: ${COMPACT_FRAME_WIDTH - 1}px)`).matches;
  const player = new ScenePlayer({
    get timeline() {
      return timeline;
    },
    get onFinished() {
      return onFinished;
    },
  });

  let frameNode = $state<HTMLDivElement>();
  let width = $state<number>();
  let height = $state(0);
  let mounted = $state(false);
  let view = $state.raw<CameraView | null>(null);
  let findX = $state<number | null>(null);

  const compact = $derived(width === undefined ? initialCompact : width < COMPACT_FRAME_WIDTH);
  const frame = $derived(timeline.frameAt(player.elapsedMs));
  const findTarget = $derived(frame.dither.find?.target ?? null);
  const findStrength = $derived(frame.dither.find?.strength ?? 0);
  const find = $derived(
    findX === null || findStrength <= 0 ? null : { x: findX, strength: findStrength },
  );
  const geometryRevision = $derived(
    (width ?? 0) + height + (view ? view.x + view.y + view.scale : 0),
  );

  const report = ({ view: nextView, findX: nextFindX }: CameraReport) => {
    view = nextView;
    findX = nextFindX;
  };

  onMount(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => player.setReducedMotion(media.matches);
    updateMotion();
    mounted = true;
    media.addEventListener("change", updateMotion);

    return () => {
      media.removeEventListener("change", updateMotion);
      player.destroy();
    };
  });

  $effect(() => {
    if (frameNode) return player.register({ element: frameNode, coordinator, minVisibility });
  });

  $effect(() => player.drive());
</script>

{#snippet variant(mobile: boolean)}
  <div class={["scene-variant", mobile && "scene-variant-compact"]}>
    <SceneCamera
      cue={frame.camera}
      find={findTarget}
      compact={mobile}
      width={width ?? 0}
      {height}
      desktopHeight={canvasHeight}
      snap={player.snap}
      elapsedMs={player.elapsedMs}
      reducedMotion={player.reducedMotion}
      onReport={report}
    >
      {@render canvas({
        state: frame.state,
        compact: mobile,
        active: player.playing,
        elapsedMs: player.elapsedMs,
      })}
    </SceneCamera>
  </div>
{/snippet}

<figure
  class="scene-demo"
  data-scene-demo={timeline.id}
  data-playback={player.status}
  data-elapsed-ms={Math.round(player.elapsedMs)}
  data-duration-ms={timeline.durationMs}
  data-compact={compact}
  data-hydrated={mounted ? "" : undefined}
>
  <DitherField
    {preset}
    class="scene-demo-field"
    {avoid}
    order={frame.dither.order}
    {find}
    suspended={!player.playing}
  />

  <div
    class="scene-frame"
    data-fade-top={view && view.y < -1 ? "" : undefined}
    data-fade-bottom={!compact && frame.camera.zoom > 1 ? "" : undefined}
    style:--scene-aspect={canvasHeight === CANVAS_HEIGHT ? undefined : `${CANVAS_WIDTH} / ${canvasHeight}`}
    bind:this={frameNode}
    bind:clientWidth={width}
    bind:clientHeight={height}
    inert
    aria-hidden="true"
    data-nosnippet
  >
    {#if !(browser && compact)}
      {@render variant(false)}
    {/if}
    {#if !browser || compact}
      {@render variant(true)}
    {/if}
    <StoryCursor
      cursor={frame.cursor}
      stage={frameNode}
      {compact}
      active={player.playing}
      reducedMotion={player.reducedMotion}
      {geometryRevision}
    />
  </div>

  <div class="scene-control-row">
    <SceneControls
      scene={timeline.id}
      {label}
      beats={timeline.beats}
      status={player.status}
      elapsedMs={player.elapsedMs}
      durationMs={timeline.durationMs}
      currentBeat={player.currentBeat}
      reducedMotion={player.reducedMotion}
      onToggle={() => player.toggle()}
      onReplay={() => player.replay()}
      onSeek={(index) => player.seek(index)}
    />
  </div>

  <figcaption class="sr-only">{narration}</figcaption>
</figure>
