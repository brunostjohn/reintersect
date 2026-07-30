<script lang="ts">
  import type { WithoutChildren } from "bits-ui";
  import Crop from "@lucide/svelte/icons/crop";
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import { useImageCropperCrop } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  const {
    variant = "default",
    size = "sm",
    ...rest
  }: Omit<WithoutChildren<ButtonProps>, "onclick"> = $props();

  const cropState = useImageCropperCrop();
</script>

<Button {...rest} {size} {variant} onclick={cropState.onclick}>
  <Crop />
  <span>Crop</span>
</Button>
