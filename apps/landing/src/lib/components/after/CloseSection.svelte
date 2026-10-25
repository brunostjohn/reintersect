<script lang="ts">
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import TalkCta from "$lib/components/cta/TalkCta.svelte";
  import ClosingSculpture from "$lib/components/homepage/ClosingSculpture.svelte";
  import { CLOSE_COPY } from "$lib/copy/home";
  import "./close.css";

  interface Props {
    surface?: CtaSurface;
  }

  const { surface = "close" }: Props = $props();
</script>

<section class="after-close" aria-labelledby="close-title">
  <ClosingSculpture suspended={false} />
  <div class="after-close-copy">
    <h2 id="close-title">{CLOSE_COPY.heading}</h2>
    <p>{CLOSE_COPY.line}</p>
    <div class="after-close-actions">
      <PrimaryCta {surface} />
      <TalkCta {surface} variant="button" />
    </div>
  </div>
</section>
