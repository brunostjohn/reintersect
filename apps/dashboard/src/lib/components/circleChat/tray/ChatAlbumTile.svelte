<script module lang="ts">
  const BLURHASH_FALLBACK_WIDTH = 4;

  const BLURHASH_FALLBACK_HEIGHT = 3;

  const LOADED_SOURCES = new Set<string>();
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import ImageOffIcon from "@lucide/svelte/icons/image-off";
  import { m } from "@reintersect/copy/messages";
  import {
    attachmentThumbUrl,
    attachmentVariantUrl,
    attachmentViewerUrl,
    buildAttachmentPictureSources,
  } from "@reintersect/tiptap-svelte";
  import BlurhashCanvas from "@reintersect/ui/components/BlurhashCanvas";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { useImageGallery } from "$lib/components/agents/mdx/lightbox/context";
  import ChatAlbumVideoTile from "./ChatAlbumVideoTile.svelte";
  import { isVideoView } from "./trayLayout";

  interface Props {
    view: MessageAttachmentView;
    overflow?: number;
    class?: string;
  }

  const { view, overflow = 0, class: className }: Props = $props();

  const gallery = useImageGallery();

  let tileWidth = $state(0);
  let tileHeight = $state(0);

  const asset = $derived({ fileUploadId: view.fileUploadId, title: view.fileName });
  const thumbUrl = $derived(attachmentThumbUrl(asset));
  const source = $derived(view.previewUrl ?? (view.downloadable ? thumbUrl : undefined));
  const srcset = $derived(
    view.previewUrl === undefined && view.downloadable
      ? buildAttachmentPictureSources({
          ...asset,
          variantUrl: attachmentVariantUrl,
          width: view.width,
          sizes: "448px",
        }).srcset
      : undefined,
  );
  const sourceWidth = $derived(
    Math.ceil(
      Math.max(tileWidth, view.width && view.height ? (tileHeight * view.width) / view.height : 0),
    ),
  );
  const label = $derived(
    overflow > 0
      ? m.circle_chat_stream_album_overflow_label({ count: overflow })
      : m.circle_chat_stream_album_view({ fileName: view.fileName }),
  );

  const galleryAttachment = gallery?.attach(() => ({
    src: view.previewUrl ?? attachmentViewerUrl(asset),
    thumbnailSrc: view.previewUrl ?? thumbUrl,
    alt: view.fileName,
    width: view.width ?? 0,
    height: view.height ?? 0,
    blurhash: view.blurhash,
  }));

  const warmSource = untrack(() =>
    source !== undefined && LOADED_SOURCES.has(source) ? source : undefined,
  );

  let loadedSource = $state<string | undefined>(warmSource);
  let failedSource = $state<string>();

  const loaded = $derived(source !== undefined && loadedSource === source);
  const failed = $derived(source !== undefined && failedSource === source);

  const trackLoad: Attachment<HTMLImageElement> = (image) => {
    const settle = () => {
      const settled = image.getAttribute("src") ?? undefined;

      if (settled !== undefined) LOADED_SOURCES.add(settled);
      loadedSource = settled;
    };

    if (image.complete && image.naturalWidth > 0) settle();

    image.addEventListener("load", settle);

    return () => image.removeEventListener("load", settle);
  };
</script>

{#if isVideoView(view)}
  <ChatAlbumVideoTile {view} class={className} />
{:else}
  <button
    type="button"
    title={view.fileName}
    aria-label={label}
    class={cn(
      "relative block cursor-zoom-in overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      !loaded && "bg-muted/45",
      className,
    )}
    data-album-tile="image"
    bind:clientWidth={tileWidth}
    bind:clientHeight={tileHeight}
    {@attach galleryAttachment}
  >
    {#if failed}
      <span class="grid size-full place-items-center text-muted-foreground">
        <ImageOffIcon class="size-5" aria-hidden="true" />
      </span>
    {:else}
      {#if view.blurhash && warmSource === undefined}
        <BlurhashCanvas
          show
          hash={view.blurhash}
          width={view.width ?? BLURHASH_FALLBACK_WIDTH}
          height={view.height ?? BLURHASH_FALLBACK_HEIGHT}
          class={cn(
            "absolute inset-0 size-full transition-opacity duration-0",
            loaded && "opacity-0 delay-200",
          )}
        />
      {:else if !loaded}
        <span class="shimmer-block absolute inset-0 bg-muted" aria-hidden="true"></span>
      {/if}

      {#if source !== undefined}
        <img
          src={source}
          {srcset}
          sizes={srcset === undefined ? undefined : `${sourceWidth || 448}px`}
          alt={view.fileName}
          loading="lazy"
          decoding="async"
          draggable="false"
          class={cn(
            "relative size-full object-cover transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
            !loaded && "opacity-0",
          )}
          onerror={(event) => (failedSource = event.currentTarget.getAttribute("src") ?? undefined)}
          {@attach trackLoad}
        >
      {/if}
    {/if}

    {#if overflow > 0}
      <span
        class="absolute inset-0 grid place-items-center bg-black/50 text-lg font-semibold tabular-nums text-white"
        aria-hidden="true"
      >
        {m.circle_chat_stream_album_overflow({ count: overflow })}
      </span>
    {/if}
  </button>
{/if}
