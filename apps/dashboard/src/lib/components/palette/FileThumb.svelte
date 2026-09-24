<script lang="ts">
  import type { AssetKind } from "@reintersect/effect/types";
  import File from "@lucide/svelte/icons/file";
  import FileText from "@lucide/svelte/icons/file-text";
  import ImageIcon from "@lucide/svelte/icons/image";
  import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";

  interface Props {
    fileUploadId: string;
    assetKind: AssetKind;
  }

  const { fileUploadId, assetKind }: Props = $props();

  let failedSrc = $state<string | null>(null);
  const candidate = $derived(
    assetKind === "image" ? attachmentThumbUrl({ fileUploadId }) : undefined,
  );
  const src = $derived(candidate !== failedSrc ? candidate : undefined);
</script>

{#if src}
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
{:else if assetKind === "image"}
  <ImageIcon aria-hidden="true" />
{:else if assetKind === "other"}
  <File aria-hidden="true" />
{:else}
  <FileText aria-hidden="true" />
{/if}
