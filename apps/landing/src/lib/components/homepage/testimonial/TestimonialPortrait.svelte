<script lang="ts">
  import { createOrnamentCapture } from "$lib/analytics/ornament";
  import portrait from "$lib/assets/testimonials/konstantin-wohlwend.jpg?w=200;320;480;640&enhanced";
  import DitherImage from "$lib/components/homepage/DitherImage.svelte";

  interface Props {
    suspended: boolean;
    frame?: HTMLElement;
  }

  let { suspended, frame = $bindable() }: Props = $props();

  const captureEngagement = createOrnamentCapture("portrait");
  let ready = $state(false);
</script>

<div class="proof-portrait" class:proof-portrait-ready={ready} bind:this={frame}>
  <enhanced:img
    class="proof-portrait-standin"
    src="$lib/assets/testimonials/konstantin-wohlwend-dither.png?w=298&format=webp;png&lossless=true"
    sizes="298px"
    alt=""
    loading="lazy"
  />
  <DitherImage
    preset="portrait"
    source={{ kind: "picture", picture: portrait, sizes: "300px" }}
    class="proof-portrait-field"
    motion="light"
    {suspended}
    onReady={() => {
      ready = true;
    }}
    onEngage={captureEngagement}
  />
  <enhanced:img
    class="proof-portrait-lens"
    src={portrait}
    sizes="300px"
    alt=""
    loading="lazy"
    decoding="async"
  />
</div>
