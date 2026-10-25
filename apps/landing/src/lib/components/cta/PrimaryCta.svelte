<script lang="ts">
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import { onMount } from "svelte";
  import { captureCtaClicked } from "$lib/analytics/landing-events";
  import { CTA_COPY } from "$lib/copy/site";
  import { signupHref } from "$lib/links";
  import "./cta.css";

  interface Props {
    surface: CtaSurface;
    size?: "default" | "compact";
    variant?: "button" | "link";
    label?: string;
  }

  const {
    surface,
    size = "default",
    variant = "button",
    label = CTA_COPY.primary,
  }: Props = $props();

  let href = $state(signupHref(new URLSearchParams()));

  const recordClick = () => {
    captureCtaClicked({ surface, destination: "signup" });
  };

  onMount(() => {
    href = signupHref(new URLSearchParams(location.search));
  });
</script>

{#if variant === "link"}
  <a {href} class="cta-link" onclick={recordClick}>{label}</a>
{:else}
  <a {href} class="cta-button" data-tone="primary" data-size={size} onclick={recordClick}
    >{label}</a
  >
{/if}
