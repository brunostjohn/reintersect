<script lang="ts">
  import type { AssetKind } from "@reintersect/effect/types";
  import Film from "@lucide/svelte/icons/film";
  import ImageIcon from "@lucide/svelte/icons/image";
  import Play from "@lucide/svelte/icons/play";
  import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";

  interface Props {
    fileUploadId: string;
    fileName: string;
    mimeType: string;
    assetKind: AssetKind;
  }

  const { fileUploadId, fileName, mimeType, assetKind }: Props = $props();

  let failedSrc = $state<string | null>(null);
  const candidate = $derived(
    assetKind === "image" || assetKind === "pdf" || assetKind === "video"
      ? attachmentThumbUrl({ fileUploadId })
      : undefined,
  );
  const src = $derived(candidate !== failedSrc ? candidate : undefined);
</script>

{#if assetKind === "image" || assetKind === "video"}
  <span
    class="relative flex size-8 items-center justify-center overflow-hidden rounded-md border border-border/70"
  >
    {#if src}
      <img
        {src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class="size-full object-cover"
        onerror={() => {
          failedSrc = src;
        }}
      >
      {#if assetKind === "video"}
        <span
          aria-hidden="true"
          class="absolute flex size-4 items-center justify-center rounded-full bg-background/80 text-foreground"
        >
          <Play class="size-2.5 translate-x-px fill-current" />
        </span>
      {/if}
    {:else if assetKind === "video"}
      <Film class="size-4" aria-hidden="true" />
    {:else}
      <ImageIcon class="size-4" aria-hidden="true" />
    {/if}
  </span>
{:else if src}
  <img
    {src}
    alt=""
    loading="lazy"
    decoding="async"
    draggable="false"
    class="size-8 object-cover"
    onerror={() => {
      failedSrc = src;
    }}
  >
{:else}
  <FileTypeIcon {fileName} {mimeType} size={18} />
{/if}
