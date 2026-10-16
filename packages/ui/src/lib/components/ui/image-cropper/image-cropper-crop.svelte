<script lang="ts">
  import type { WithoutChildren } from "bits-ui";
  import Crop from "@lucide/svelte/icons/crop";
  import { m } from "@reintersect/copy/messages";
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import { useImageCropperCrop } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  const {
    variant = "default",
    size = "sm",
    ...rest
  }: Omit<WithoutChildren<ButtonProps>, "onclick"> = $props();

  const cropState = useImageCropperCrop();
</script>

<Button {...rest} {size} {variant} disabled={!cropState.ready} onclick={cropState.onclick}>
  <Crop />
  <span>{m.ui_image_cropper_crop()}</span>
</Button>
