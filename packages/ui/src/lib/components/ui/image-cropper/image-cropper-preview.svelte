<script lang="ts">
  import type { ImageCropperPreviewProps } from "#lib/components/ui/image-cropper/types.js";
  import Upload from "@lucide/svelte/icons/upload";
  import { m } from "@reintersect/copy/messages";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import { useImageCropperPreview } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";
  import { cn } from "#lib/utils.js";

  const { child, class: className }: ImageCropperPreviewProps = $props();

  const previewState = useImageCropperPreview();
</script>

{#if child}
  {@render child({ src: previewState.rootState.src })}
{:else}
  <Avatar.Root
    class={cn("size-20 ring-2 ring-accent ring-offset-2 ring-offset-background", className)}
  >
    <Avatar.Image src={previewState.rootState.src} />
    <Avatar.Fallback>
      <Upload class="size-4" />
      <span class="sr-only">{m.ui_image_cropper_upload_image()}</span>
    </Avatar.Fallback>
  </Avatar.Root>
{/if}
