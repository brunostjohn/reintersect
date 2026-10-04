<script lang="ts">
  import type { EmbedPosterImage } from "./poster";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { on } from "svelte/events";
  import { isImageSrcLoaded, markImageSrcLoaded } from "#svelte/nodes/image/loadedImageSrcs.ts";
  import { markPosterFailed } from "./poster";

  interface Props {
    image: EmbedPosterImage;
  }

  const { image }: Props = $props();

  const poster = untrack(() => image);

  let loaded = $state(isImageSrcLoaded(poster.src));

  const accept = (node: HTMLImageElement) => {
    if (node.naturalWidth < poster.minNaturalWidth) {
      markPosterFailed(poster.src);
      return;
    }

    markImageSrcLoaded(poster.src);
    loaded = true;
  };

  const settle = (node: HTMLImageElement) => {
    if (node.complete && node.naturalWidth > 0) accept(node);

    return on(node, "load", () => accept(node));
  };
</script>

<picture>
  {#each poster.sources as source (source.type)}
    <source type={source.type} srcset={source.srcset} sizes={poster.sizes}>
  {/each}
  <img
    src={poster.src}
    srcset={poster.srcset}
    sizes={poster.sizes}
    alt=""
    decoding="async"
    draggable="false"
    class={cn(
      "absolute inset-0 size-full object-cover transition-opacity duration-200 ease-out",
      loaded ? "opacity-100" : "opacity-0",
    )}
    style:transform={poster.scale === 1 ? undefined : `scale(${poster.scale})`}
    onerror={() => markPosterFailed(poster.src)}
    {@attach settle}
  >
</picture>
