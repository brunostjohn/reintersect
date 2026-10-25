<script lang="ts">
  import type { DemoAction } from "$lib/analytics/landing-events";
  import type { SceneBeat, SceneId, ScenePlaybackStatus } from "$lib/components/scenes/types";
  import { captureDemoControlled } from "$lib/analytics/landing-events";
  import Icon from "$lib/components/Icon.svelte";
  import { CONTROL_COPY } from "$lib/copy/home";
  import { beatFills } from "./beats";

  interface Props {
    scene: SceneId;
    label: string;
    beats: readonly SceneBeat[];
    status: ScenePlaybackStatus;
    elapsedMs: number;
    durationMs: number;
    currentBeat: number;
    reducedMotion: boolean;
    onToggle: () => void;
    onReplay: () => void;
    onSeek: (index: number) => void;
  }

  const {
    scene,
    label,
    beats,
    status,
    elapsedMs,
    durationMs,
    currentBeat,
    reducedMotion,
    onToggle,
    onReplay,
    onSeek,
  }: Props = $props();

  const playing = $derived(status === "playing");
  const fills = $derived(
    beatFills({ beats, elapsedMs, durationMs, settledIndex: reducedMotion ? currentBeat : null }),
  );

  const toggleAction = (): DemoAction => {
    if (status === "playing") return "pause";
    if (status === "finished") return "replay";

    return "play";
  };

  const toggle = () => {
    captureDemoControlled({ scene, action: toggleAction() });
    onToggle();
  };

  const replay = () => {
    captureDemoControlled({ scene, action: "replay" });
    onReplay();
  };

  const seek = (index: number) => {
    captureDemoControlled({ scene, action: "seek" });
    onSeek(index);
  };
</script>

<div class="scene-controls" data-scene-controls={scene}>
  {#if !reducedMotion}
    <button
      type="button"
      class="scene-control"
      aria-label={playing ? CONTROL_COPY.pause : CONTROL_COPY.play}
      data-scene-control="toggle"
      onclick={toggle}
    >
      <Icon id={playing ? "pause" : "play"} size={16} aria-hidden="true" />
    </button>
  {/if}
  <button
    type="button"
    class="scene-control"
    aria-label={CONTROL_COPY.replay(label)}
    data-scene-control="replay"
    onclick={replay}
  >
    <Icon id="rotate-ccw" size={16} aria-hidden="true" />
  </button>

  {#if beats.length > 0}
    <div class="scene-beats">
      {#each beats as beat, index (beat.id)}
        <button
          type="button"
          class="scene-beat"
          aria-label={CONTROL_COPY.seek(index + 1, beats.length)}
          aria-current={index === currentBeat ? "step" : undefined}
          data-beat={beat.id}
          onclick={() => seek(index)}
        >
          <span class="scene-beat-track">
            <span class="scene-beat-fill" style:transform={`scaleX(${fills[index] ?? 0})`}></span>
          </span>
        </button>
      {/each}
    </div>
  {/if}
</div>
