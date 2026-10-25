<script module lang="ts">
  import { HERO_TIMELINE } from "$lib/components/scenes/hero/timeline";

  const CANVAS_HEIGHT = 560;
  const POSTER_MS = HERO_TIMELINE.posterMs ?? HERO_TIMELINE.durationMs;
  const POSTER_STATE = HERO_TIMELINE.frameAt(POSTER_MS).state;
</script>

<script lang="ts">
  import DitherField from "$lib/components/homepage/DitherField.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import HeroCanvas from "$lib/components/scenes/hero/HeroCanvas.svelte";
  import "./og-card.css";
</script>

<section class="og-card">
  <div class="og-brand"><LogoWithText /></div>
  <div class="og-mockup">
    <DitherField preset="hero" class="og-light" standin />
    <div class="og-mockup-clip" inert aria-hidden="true">
      <div
        class="og-canvas"
        style:height={`${CANVAS_HEIGHT}px`}
        style:--replica-canvas-height={`${CANVAS_HEIGHT}px`}
      >
        <HeroCanvas state={POSTER_STATE} compact={false} elapsedMs={POSTER_MS} />
      </div>
    </div>
  </div>
</section>
