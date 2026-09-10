<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { useImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  const props: Omit<
    ComponentProps<typeof InteractiveImage>,
    "naturalWidth" | "naturalHeight" | "onNaturalSize" | "onView"
  > = $props();

  const interactive = useRichContentInteractive();
  const gallery = useImageGallery();

  let naturalWidth = $state<number | undefined>(undefined);
  let naturalHeight = $state<number | undefined>(undefined);

  const onNaturalSize = (width: number, height: number) => {
    naturalWidth = width;
    naturalHeight = height;
  };

  const galleryImage = gallery?.register(() => props);
</script>

<div class="contents" {@attach galleryImage?.attach}>
  {#if interactive.current}
    <InteractiveImage
      {...props}
      {naturalWidth}
      {naturalHeight}
      {onNaturalSize}
      onView={(event) => galleryImage?.open(event)}
    />
  {:else}
    <StaticImage {...props} {naturalWidth} {naturalHeight} {onNaturalSize} />
  {/if}
</div>
