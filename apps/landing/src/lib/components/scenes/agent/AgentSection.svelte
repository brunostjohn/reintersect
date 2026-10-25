<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";
  import AgentCanvas from "./AgentCanvas.svelte";
  import { AGENT_TIMELINE } from "./timeline";
  import "$lib/components/scenes/decision/section.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="story-scene" aria-labelledby="scene-agent-title">
  <div class="story-scene-copy">
    <h2 id="scene-agent-title">{SCENE_COPY.agent.heading}</h2>
    <p class="story-scene-line">{SCENE_COPY.agent.line}</p>
  </div>

  <SceneDemo
    timeline={AGENT_TIMELINE}
    {coordinator}
    preset="agent"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.agent}
    narration={SCENE_COPY.agent.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <AgentCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>
</section>
