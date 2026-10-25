<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";
  import CallsCanvas from "./CallsCanvas.svelte";
  import { CALLS_TIMELINE } from "./timeline";
  import "$lib/components/scenes/decision/section.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="story-scene" aria-labelledby="scene-calls-title">
  <div class="story-scene-copy">
    <h2 id="scene-calls-title">{SCENE_COPY.calls.heading}</h2>
    <p class="story-scene-line">{SCENE_COPY.calls.line}</p>
  </div>

  <SceneDemo
    timeline={CALLS_TIMELINE}
    {coordinator}
    preset="calls"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.calls}
    narration={SCENE_COPY.calls.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <CallsCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>
</section>
