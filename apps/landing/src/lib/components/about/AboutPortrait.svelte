<script lang="ts">
  import type { Picture } from "@sveltejs/enhanced-img";
  import DitherImage from "$lib/components/homepage/DitherImage.svelte";

  interface Props {
    picture: Picture;
    standin: Picture;
    cropTop?: number;
  }

  const { picture, standin, cropTop = 0 }: Props = $props();

  const PORTRAIT_SIZES = "(min-width: 900px) 320px, 200px";
</script>

<div
  class="about-portrait"
  style:--portrait-aspect={picture.img.w / picture.img.h}
  style:--portrait-crop-top={cropTop}
>
  <enhanced:img
    class="about-portrait-standin about-portrait-image"
    src={standin}
    sizes="313px"
    alt=""
    decoding="async"
  />
  <DitherImage
    preset="portrait"
    source={{ kind: "picture", picture, sizes: PORTRAIT_SIZES }}
    motion="light"
    class="about-portrait-image"
  />
  <enhanced:img
    class="about-portrait-lens about-portrait-image"
    src={picture}
    sizes={PORTRAIT_SIZES}
    alt=""
    loading="lazy"
    decoding="async"
  />
</div>
