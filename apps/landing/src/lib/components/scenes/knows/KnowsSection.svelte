<script module lang="ts">
  import { SCENE_COPY, SCENE_LABELS } from "$lib/copy/home";

  const COPY = SCENE_COPY.knows;

  const SOURCE_AT = Math.max(0, COPY.slackFootnote.indexOf("Source:"));

  const NOTE = COPY.slackFootnote.slice(0, SOURCE_AT);

  const NOTE_SOURCE = COPY.slackFootnote.slice(SOURCE_AT);

  const FOOTNOTE_ID = "slackbot-source";
</script>

<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import KnowsCanvas from "./KnowsCanvas.svelte";
  import { KNOWS_TIMELINE } from "./timeline";
  import "$lib/components/scenes/decision/section.css";
  import "./knows.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

{#snippet footnoteRef()}
  <a href="#{FOOTNOTE_ID}" class="knows-ref" aria-describedby={FOOTNOTE_ID}>1</a>
{/snippet}

<section class="story-scene" aria-labelledby="scene-knows-title">
  <div class="story-scene-copy knows-copy">
    <h2 id="scene-knows-title">{COPY.heading}</h2>
    <p class="story-scene-line">{COPY.line}</p>
    <p class="knows-slack">
      {COPY.slackLine}<sup class="knows-marker">{@render footnoteRef()}</sup>
    </p>
  </div>

  <SceneDemo
    timeline={KNOWS_TIMELINE}
    {coordinator}
    preset="knows"
    avoid=".story-scene-copy"
    label={SCENE_LABELS.knows}
    narration={COPY.narration}
  >
    {#snippet canvas({ state, compact, elapsedMs })}
      <KnowsCanvas {state} {compact} {elapsedMs} />
    {/snippet}
  </SceneDemo>

  <p class="knows-footnote" id={FOOTNOTE_ID}>
    <sup class="knows-marker" aria-hidden="true">1</sup>
    {NOTE}<a href={COPY.slackSourceHref} rel="noreferrer">{NOTE_SOURCE}</a>
  </p>
</section>
