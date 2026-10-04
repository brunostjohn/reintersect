<script lang="ts">
  import type { ReferenceImageLayout, ReferenceImageSources } from "./webImages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    sources: ReferenceImageSources;
    layout: ReferenceImageLayout;
    class?: string;
  }

  const { sources, layout, class: className }: Props = $props();

  const CONTAINER_CLASS = {
    hero: "w-full",
    cover: "relative h-full w-full",
    thumb: "shrink-0 max-w-full @md:max-w-[40%]",
  } as const satisfies Record<ReferenceImageLayout, string>;

  const IMAGE_CLASS = {
    hero: "mx-auto max-h-60 w-auto",
    cover: "w-full @md:absolute @md:inset-0 @md:h-full @md:object-cover",
    thumb: "max-h-24 w-auto rounded-md",
  } as const satisfies Record<ReferenceImageLayout, string>;

  let loaded = $state(false);
  let failed = $state(false);

  const settle = (image: HTMLImageElement) => {
    if (image.complete && image.naturalWidth > 0) loaded = true;
  };
</script>

{#if !failed}
  <div class={cn("min-w-0", CONTAINER_CLASS[layout], className)} data-layout={layout}>
    <picture>
      {#each sources.sources as source (source.type)}
        <source type={source.type} srcset={source.srcset} sizes={sources.sizes}>
      {/each}
      <img
        src={sources.src}
        srcset={sources.srcset}
        sizes={sources.sizes}
        width={sources.width}
        height={sources.height}
        alt=""
        decoding="async"
        class="block h-auto max-w-full object-contain transition-opacity duration-150 {IMAGE_CLASS[
          layout
        ]} {loaded ? 'opacity-100' : 'opacity-0'}"
        onload={() => (loaded = true)}
        onerror={() => (failed = true)}
        {@attach settle}
      >
    </picture>
  </div>
{/if}
