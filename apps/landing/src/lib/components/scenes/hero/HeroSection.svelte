<script module lang="ts">
  import { HERO_COPY } from "$lib/copy/home";

  const HEADLINE_WORDS = HERO_COPY.headline.split(" ");

  const HEADLINE_LINES = [
    HEADLINE_WORDS.slice(0, 2).join(" "),
    HEADLINE_WORDS.slice(2).join(" "),
  ] as const;
</script>

<script lang="ts">
  import type { SceneCoordinator } from "$lib/components/scenes/types";
  import Backers from "$lib/components/cta/Backers.svelte";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import TalkCta from "$lib/components/cta/TalkCta.svelte";
  import SceneDemo from "$lib/components/scenes/engine/SceneDemo.svelte";
  import { SCENE_LABELS } from "$lib/copy/home";
  import HeroCanvas from "./HeroCanvas.svelte";
  import { HERO_CANVAS_HEIGHT, HERO_MIN_VISIBILITY, HERO_TIMELINE } from "./timeline";
  import "./hero.css";

  interface Props {
    coordinator: SceneCoordinator | undefined;
  }

  const { coordinator }: Props = $props();
</script>

<section class="hero" aria-labelledby="hero-title">
  <div class="hero-copy">
    <div class="hero-heading">
      <h1 id="hero-title" class="hero-title">{HEADLINE_LINES[0]}<br>{HEADLINE_LINES[1]}</h1>
    </div>

    <div class="hero-invitation">
      <p class="hero-subtitle">{HERO_COPY.subtitle}</p>
      <div class="hero-actions">
        <PrimaryCta surface="hero" />
        <span class="hero-talk-button"><TalkCta surface="hero" variant="button" /></span>
        <span class="hero-talk-link"><TalkCta surface="hero" variant="link" /></span>
      </div>
      <div class="hero-notes">
        <Backers />
      </div>
    </div>
  </div>

  <div class="hero-stage">
    <SceneDemo
      timeline={HERO_TIMELINE}
      {coordinator}
      preset="hero"
      avoid=".hero-copy"
      label={SCENE_LABELS.hero}
      narration={HERO_COPY.narration}
      canvasHeight={HERO_CANVAS_HEIGHT}
      minVisibility={HERO_MIN_VISIBILITY}
    >
      {#snippet canvas({ state, compact, elapsedMs })}
        <HeroCanvas {state} {compact} {elapsedMs} />
      {/snippet}
    </SceneDemo>
  </div>
</section>
