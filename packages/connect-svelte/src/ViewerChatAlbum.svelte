<script module lang="ts">
  import type { AlbumShape } from "./viewerChatTray";

  const GRID_CLASS: { readonly [Shape in Exclude<AlbumShape, "single">]: string } = {
    pair: "grid-cols-2 aspect-[2/1]",
    trio: "grid-cols-2 grid-rows-2 aspect-[3/2]",
    quad: "grid-cols-2 grid-rows-2 aspect-[3/2]",
  };

  const FRAME_CLASS =
    "isolate overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding";

  const SINGLE_SIZES = "(min-width: 640px) 448px, 90vw";

  const TILE_SIZES = "(min-width: 640px) 224px, 45vw";
</script>

<script lang="ts">
  import type { ChatTrayFile } from "./viewerChatTray";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { albumLayout, albumPicture, singleAspect, singleWidth } from "./viewerChatTray";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    photos: ReadonlyArray<ChatTrayFile>;
    class?: string;
  }

  const { photos, class: className }: Props = $props();

  const viewer = useViewerContent();

  const layout = $derived(albumLayout(photos.length));
  const shown = $derived(photos.slice(0, layout.visible));
  const [first] = $derived(photos);

  const resolve = (url: string) => viewer?.resolveUrl(url) ?? url;
</script>

{#snippet tile(photo: ChatTrayFile, sizes: string, overflow: number, tileClass: string)}
  {@const picture = albumPicture({ file: photo.file, resolve })}
  <a
    href={picture.href}
    target="_blank"
    rel="noopener"
    class={cn(
      "relative block overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      tileClass,
    )}
    aria-label={m.connect_viewer_chat_album_open({ name: photo.file.name })}
    data-file-id={photo.id}
  >
    <picture class="block size-full">
      {#each picture.sources as source (source.type)}
        <source type={source.type} srcset={source.srcset} {sizes}>
      {/each}
      <img
        src={picture.src}
        alt=""
        width={photo.file.width}
        height={photo.file.height}
        loading="lazy"
        decoding="async"
        class="size-full object-cover"
      >
    </picture>
    {#if overflow > 0}
      <span
        class="absolute inset-0 grid place-items-center bg-black/55 text-lg font-semibold tabular-nums text-white"
      >
        <span aria-hidden="true">+{overflow}</span>
        <span class="sr-only">{m.connect_viewer_chat_album_more({ count: overflow })}</span>
      </span>
    {/if}
  </a>
{/snippet}

{#if layout.shape === "single" && first}
  <div
    class={cn(FRAME_CLASS, className)}
    style:aspect-ratio={singleAspect(first.file)}
    style:width={singleWidth(first.file)}
    data-album={layout.shape}
    data-testid="connect-viewer-chat-album"
  >
    {@render tile(first, SINGLE_SIZES, 0, "size-full")}
  </div>
{:else if layout.shape !== "single"}
  <div
    class={cn(FRAME_CLASS, "grid w-full gap-0.5", GRID_CLASS[layout.shape], className)}
    data-album={layout.shape}
    data-testid="connect-viewer-chat-album"
  >
    {#each shown as photo, index (photo.id)}
      {@render tile(
        photo,
        TILE_SIZES,
        index === layout.visible - 1 ? layout.overflow : 0,
        cn("size-full min-h-0", layout.shape === "trio" && index === 0 && "row-span-2"),
      )}
    {/each}
  </div>
{/if}
