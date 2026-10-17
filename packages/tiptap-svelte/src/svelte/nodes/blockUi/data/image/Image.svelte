<script module lang="ts">
  import type { ImageAttrs } from "@reintersect/tiptap/isomorphic/blockUi";

  const SIZE_CLASS = {
    thumb: "w-16",
    sm: "w-full max-w-[12rem]",
    md: "w-full max-w-sm",
    full: "w-full",
  } as const satisfies { readonly [Size in ImageAttrs["size"]]: string };

  const SLOT_SIZES = {
    thumb: "64px",
    sm: "192px",
    md: "384px",
  } as const satisfies { readonly [Size in Exclude<ImageAttrs["size"], "full">]: string };

  const FULL_SLOT_WIDTH = 672;

  const RESERVED_RATIO = 4 / 3;
</script>

<script lang="ts">
  import type {
    BlockUiImageSources,
    NaturalSize,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ImageOff from "@lucide/svelte/icons/image-off";
  import { m } from "@reintersect/copy/messages";
  import { imageBox } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { useBlockUiAssetAdapter } from "#svelte/nodes/blockUi/data/assets.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import {
    BLOCK_UI_INSET_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { useImageColumn } from "#svelte/nodes/image/imageColumn.ts";
  import { attachmentImageSizes } from "#svelte/nodes/image/pictureSources.ts";

  interface Props {
    attrs: Pick<
      ImageAttrs,
      "assetId" | "alt" | "decorative" | "aspect" | "size" | "width" | "height"
    >;
  }

  const { attrs }: Props = $props();

  const assets = useBlockUiAssetAdapter();
  const imageColumn = useImageColumn();

  let failed = $state(false);
  const sizes = $derived(
    attrs.size === "full"
      ? attachmentImageSizes({ column: imageColumn.current, slotWidth: FULL_SLOT_WIDTH })
      : SLOT_SIZES[attrs.size],
  );
  const sources = $derived.by(() => {
    const responsive = assets?.imageSources?.({
      assetId: attrs.assetId,
      width: attrs.width,
      sizes,
    });

    if (responsive) return responsive;

    const original = assets?.imageUrl(attrs.assetId);

    return original === undefined ? undefined : { src: original };
  });
  const decorative = $derived(attrs.decorative === true || attrs.alt === undefined);
  const natural = $derived<NaturalSize | undefined>(
    attrs.width !== undefined && attrs.height !== undefined
      ? { width: attrs.width, height: attrs.height }
      : undefined,
  );
  const stored = $derived(imageBox({ aspect: attrs.aspect, size: attrs.size, natural }));
  const box = $derived({ ...stored, ratio: stored.ratio ?? RESERVED_RATIO });
</script>

{#snippet picture(image: BlockUiImageSources)}
  <img
    src={image.src}
    srcset={image.srcset}
    sizes={image.sizes}
    alt={decorative ? "" : attrs.alt}
    loading="lazy"
    decoding="async"
    class={cn("block h-full w-full", box.fit === "cover" ? "object-cover" : "object-contain")}
    onerror={() => (failed = true)}
  >
{/snippet}

{#if sources !== undefined}
  <figure
    class={cn(
      "notiptap relative m-0 max-h-[28rem] overflow-hidden rounded-lg after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:ring-1 after:ring-inset after:ring-foreground/10 after:content-['']",
      SIZE_CLASS[attrs.size],
      failed && "bg-foreground/[0.04]",
    )}
    style:aspect-ratio={box.ratio}
    style:min-height="{box.minHeight}px"
    aria-hidden={decorative ? "true" : undefined}
    data-type="uiImage"
    data-ratio={box.ratio}
  >
    {#if failed}
      <div
        class="flex h-full w-full items-center justify-center gap-1.5 p-3 text-tone-neutral"
        title={attrs.size === "thumb" ? attrs.alt : undefined}
      >
        <ImageOff class="size-4 shrink-0" aria-hidden="true" />
        {#if !decorative && attrs.alt !== undefined && attrs.size !== "thumb"}
          <BlockUiLabel labelRole="meta" text={attrs.alt} class={BLOCK_UI_TYPE.meta} />
        {/if}
      </div>
    {:else if decorative}
      {@render picture(sources)}
    {:else}
      <a
        href={sources.src}
        target="_blank"
        rel="noopener noreferrer"
        class={cn("block h-full rounded-lg", BLOCK_UI_INSET_FOCUS_RING_CLASS)}
        aria-label={m.common_a11y_view_image_with_alt({ alt: attrs.alt ?? "" })}
      >
        {@render picture(sources)}
      </a>
    {/if}
  </figure>
{/if}
