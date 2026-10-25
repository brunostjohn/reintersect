<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";
  import DecisionCanvas from "./DecisionCanvas.svelte";
  import { DECISION_TIMELINE } from "./timeline";
  import "./section.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="story-scene" aria-labelledby="scene-decision-title">
  <div class="story-scene-copy">
    <h2 id="scene-decision-title">{SCENE_COPY.decision.heading}</h2>
    <p class="story-scene-line">{SCENE_COPY.decision.line}</p>
  </div>

  <SceneDemo
    timeline={DECISION_TIMELINE}
    {coordinator}
    preset="decision"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.decision}
    narration={SCENE_COPY.decision.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <DecisionCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>
</section>
