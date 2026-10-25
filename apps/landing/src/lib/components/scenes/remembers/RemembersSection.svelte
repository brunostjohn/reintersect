<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";
  import RemembersCanvas from "./RemembersCanvas.svelte";
  import { REMEMBERS_TIMELINE } from "./timeline";
  import "$lib/components/scenes/decision/section.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="story-scene" aria-labelledby="scene-remembers-title">
  <div class="story-scene-copy">
    <h2 id="scene-remembers-title">{SCENE_COPY.remembers.heading}</h2>
    <p class="story-scene-line">{SCENE_COPY.remembers.line}</p>
  </div>

  <SceneDemo
    timeline={REMEMBERS_TIMELINE}
    {coordinator}
    preset="remembers"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.remembers}
    narration={SCENE_COPY.remembers.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <RemembersCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>
</section>
