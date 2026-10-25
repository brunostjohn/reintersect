<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";
  import { WAITING_TIMELINE } from "./timeline";
  import WaitingCanvas from "./WaitingCanvas.svelte";
  import "$lib/components/scenes/decision/section.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="story-scene" aria-labelledby="scene-waiting-title">
  <div class="story-scene-copy">
    <h2 id="scene-waiting-title">{SCENE_COPY.waiting.heading}</h2>
    <p class="story-scene-line">{SCENE_COPY.waiting.line}</p>
  </div>

  <SceneDemo
    timeline={WAITING_TIMELINE}
    {coordinator}
    preset="waiting"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.waiting}
    narration={SCENE_COPY.waiting.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <WaitingCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>
</section>
