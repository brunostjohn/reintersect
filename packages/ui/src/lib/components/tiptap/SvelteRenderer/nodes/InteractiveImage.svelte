<script lang="ts">
  import Zoom from "svelte-medium-image-zoom";
  import "svelte-medium-image-zoom/dist/styles.css";
  import Search from "@lucide/svelte/icons/search";
  import { cn } from "$lib/components/ui";

  const { src, alt, title, id, width, height } = $props();

  let isZoomed = $state(false);
  let isHovered = $state(false);

  const onZoomChange = (zoomed: boolean) => {
    isZoomed = zoomed;
  };
</script>

<div
  class="tiptap-image group relative"
  role="presentation"
  onmouseenter={() => (isHovered = true)}
  onmouseleave={() => (isHovered = false)}
>
  <Zoom is_zoomed={isZoomed} on_zoom_change={onZoomChange}>
    <!-- biome-ignore lint/a11y/useAltText: there is an alt here, fuck off -->
    <img {src} {alt} {title} {id} {width} {height} class="cursor-pointer">
  </Zoom>
</div>
