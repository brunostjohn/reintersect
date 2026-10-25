<script lang="ts">
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import { captureCtaClicked } from "$lib/analytics/landing-events";
  import { CTA_COPY } from "$lib/copy/site";
  import { TALK_HREF } from "$lib/links";
  import "./cta.css";

  interface Props {
    surface: CtaSurface;
    variant: "primary" | "button" | "link";
    label?: string;
  }

  const { surface, variant, label = CTA_COPY.talk }: Props = $props();

  const tone = $derived(variant === "primary" ? "primary" : "quiet");

  const recordClick = () => {
    captureCtaClicked({ surface, destination: "talk" });
  };
</script>

{#if variant === "link"}
  <a href={TALK_HREF} class="cta-link" onclick={recordClick}>{label}</a>
{:else}
  <a href={TALK_HREF} class="cta-button" data-tone={tone} onclick={recordClick}>{label}</a>
{/if}
