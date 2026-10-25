<script lang="ts">
  import type { WordmarkController } from "$lib/components/homepage/footer-wordmark/types";
  import { onMount } from "svelte";
  import { createOrnamentCapture } from "$lib/analytics/ornament";
  import {
    WORDMARK_DRAW_MS,
    WORDMARK_GLYPH_STAGGER_MS,
    WORDMARK_SPOTLIGHT_RADIUS,
    WORDMARK_VIEW_BOX,
    wordmarkCentre,
  } from "$lib/components/homepage/footer-wordmark/geometry";
  import { WORDMARK_GLYPHS } from "$lib/components/homepage/footer-wordmark/glyphs";
  import Icon from "$lib/components/Icon.svelte";
  import Logo from "$lib/components/Logo.svelte";
  import { FOOTER_COPY } from "$lib/copy/site";
  import { createFooterWordmark } from "./footer-wordmark";
  import "./footer.css";

  interface Props {
    suspended: boolean;
  }

  const { suspended }: Props = $props();

  const id = $props.id();
  const { x, y, width, height } = WORDMARK_VIEW_BOX;
  const viewBox = `${x} ${y} ${width} ${height}`;
  const maskHeight = 89;
  const centre = wordmarkCentre(WORDMARK_VIEW_BOX);
  let band = $state<HTMLDivElement>();
  let svg = $state<SVGSVGElement>();
  let spotlight = $state<SVGRadialGradientElement>();
  let controller = $state<WordmarkController>();

  $effect(() => controller?.setSuspended(suspended));

  onMount(() => {
    if (!(band && svg && spotlight)) return;

    const instance = createFooterWordmark({
      band,
      svg,
      spotlight,
      onEngage: createOrnamentCapture("wordmark"),
    });
    controller = instance;
    return () => instance.destroy();
  });
</script>

<footer class="homepage-footer">
  <div class="homepage-footer-links">
    <a href="/" class="homepage-footer-brand">
      <Logo />
      <span
        >Designed and engineered by Reintersect
        <span class="homepage-footer-keep">in San Francisco, California.</span></span
      >
    </a>
    <nav aria-label="Reintersect elsewhere">
      <ul>
        <li><a href="/about">{FOOTER_COPY.about}</a></li>
        <li><a href="/integrations">{FOOTER_COPY.integrations}</a></li>
        <li><a href="/compare/slack">{FOOTER_COPY.compare}</a></li>
      </ul>
      <ul>
        <li><a href="mailto:hello@reintersect.com">hello@reintersect.com</a></li>
        <li>
          <a href="https://x.com/reintersect" rel="me">
            X <Icon id="arrow-up-right" size={14} aria-hidden="true" />
          </a>
        </li>
        <li>
          <a href="https://linkedin.com/company/reintersect" rel="me">
            LinkedIn <Icon id="arrow-up-right" size={14} aria-hidden="true" />
          </a>
        </li>
      </ul>
    </nav>
    <address class="homepage-footer-address">
      21 Geary St, STE 650 Suite #534, San Francisco, CA, 94108, US
    </address>
  </div>
  <div
    bind:this={band}
    class="homepage-footer-wordmark"
    data-draw="armed"
    style:--wordmark-draw-ms={`${WORDMARK_DRAW_MS}ms`}
    style:--wordmark-stagger-ms={`${WORDMARK_GLYPH_STAGGER_MS}ms`}
  >
    <svg bind:this={svg} {viewBox} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient
          id={`${id}-ink`}
          gradientUnits="userSpaceOnUse"
          x1={x}
          y1={y}
          x2={x + width}
          y2={y + height}
        >
          <stop offset="0" stop-color="#7c4dee" />
          <stop offset="0.5" stop-color="#9b78f8" />
          <stop offset="1" stop-color="#b99cf9" />
        </linearGradient>
        <radialGradient
          bind:this={spotlight}
          id={`${id}-spot`}
          gradientUnits="userSpaceOnUse"
          cx={centre.x}
          cy={centre.y}
          r={WORDMARK_SPOTLIGHT_RADIUS}
        >
          <stop offset="0" stop-color="#fff" />
          <stop offset="1" stop-color="#000" />
        </radialGradient>
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" {x} {y} {width} height={maskHeight}>
          <rect {x} {y} {width} height={maskHeight} fill={`url(#${id}-spot)`} />
        </mask>
      </defs>
      <g class="wordmark-outline">
        {#each WORDMARK_GLYPHS as glyph (glyph.id)}
          <path d={glyph.d} pathLength="1" style:--i={glyph.order} />
        {/each}
      </g>
      <g class="wordmark-reveal" stroke={`url(#${id}-ink)`} mask={`url(#${id}-mask)`}>
        {#each WORDMARK_GLYPHS as glyph (glyph.id)}
          <path d={glyph.d} />
        {/each}
      </g>
    </svg>
  </div>
</footer>
