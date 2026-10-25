<script module lang="ts">
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";

  const READY_DWELL_MS = 200;
  const SETTLE_DELAY_MS = 150;
  const SETTLE_MS = 1700;
  const DOCS_BREAK = INTEGRATIONS_COPY.docsLink.indexOf(".") + 1;
  const DOCS_HEAD = INTEGRATIONS_COPY.docsLink.slice(0, DOCS_BREAK);
  const DOCS_TAIL = INTEGRATIONS_COPY.docsLink.slice(DOCS_BREAK);
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import { captureCtaClicked } from "$lib/analytics/landing-events";
  import DitherField from "$lib/components/homepage/DitherField.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { DEVELOPERS_HREF } from "$lib/links";
  import BlockPreview from "./BlockPreview.svelte";
  import CodePane from "./CodePane.svelte";
  import CopyCommand from "./CopyCommand.svelte";
  import "./developers.css";

  let stage = $state<HTMLDivElement>();
  let phase = $state<"rest" | "armed" | "play">("rest");
  let order = $state(1);
  let visible = $state(false);

  const recordDocs = () => {
    captureCtaClicked({ surface: "integrations", destination: "developers" });
  };

  onMount(() => {
    if (!stage) return;

    const node = stage;
    const playback = { frame: 0, dwell: 0 };
    const box = node.getBoundingClientRect();
    const onscreen = box.top < window.innerHeight && box.bottom > 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const settle = (start: number) => (now: number) => {
      order = Math.min(1, Math.max(0, (now - start) / SETTLE_MS));
      if (order < 1) playback.frame = requestAnimationFrame(settle(start));
    };

    const play = () => {
      phase = "play";
      playback.frame = requestAnimationFrame((now) => settle(now + SETTLE_DELAY_MS)(now));
    };

    if (!(still || onscreen)) {
      phase = "armed";
      order = 0;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;

        visible = entry.isIntersecting;
        if (phase !== "armed") return;

        clearTimeout(playback.dwell);
        if (entry.intersectionRatio >= 0.5)
          playback.dwell = window.setTimeout(play, READY_DWELL_MS);
      },
      { threshold: [0, 0.5] },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(playback.frame);
      clearTimeout(playback.dwell);
    };
  });
</script>

<section id="developers" class="dev" aria-labelledby="integrations-build" data-phase={phase}>
  <div class="dev-head">
    <h2 id="integrations-build">{INTEGRATIONS_COPY.buildHeading}</h2>
    <p>{INTEGRATIONS_COPY.build}</p>
  </div>

  <div bind:this={stage} class="dev-stage-wrap">
    <DitherField preset="hero" class="dev-field" avoid=".dev-head" {order} suspended={!visible} />
    <div class="dev-stage" inert aria-hidden="true" data-nosnippet>
      <CodePane />
      <BlockPreview />
    </div>
  </div>

  <div class="dev-foot">
    <a
      href={DEVELOPERS_HREF}
      class="dev-docs"
      aria-label={INTEGRATIONS_COPY.docsLink}
      onclick={recordDocs}
    >
      <span>{DOCS_HEAD}</span>
      <span class="dev-docs-tail">{DOCS_TAIL}<Icon id="arrow-up-right" size={40} /></span>
    </a>
    <CopyCommand />
  </div>
</section>
