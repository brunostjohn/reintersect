<script lang="ts">
  import { browser } from "$app/environment";
  import ProductCanvas from "$lib/components/homepage/product/ProductCanvas.svelte";
  import { HERO_STATE } from "./chapter-timeline";
  import "./hero-preview.css";

  const COMPACT_DISPLAY_WIDTH = 600;
  const initialCompact = browser && window.matchMedia("(max-width: 695px)").matches;

  let width = $state<number>();
  const compact = $derived(width === undefined ? initialCompact : width < COMPACT_DISPLAY_WIDTH);
</script>

<div
  class="hero-product-display"
  data-product-scene="hero"
  data-nosnippet
  aria-hidden="true"
  inert
  bind:clientWidth={width}
>
  {#if !(browser && compact)}
    <div class="hero-product-desktop">
      <ProductCanvas state={HERO_STATE} onAction={() => {}} />
    </div>
  {/if}
  {#if !browser || compact}
    <div class="hero-product-mobile">
      <ProductCanvas state={HERO_STATE} compact onAction={() => {}} />
    </div>
  {/if}
</div>
