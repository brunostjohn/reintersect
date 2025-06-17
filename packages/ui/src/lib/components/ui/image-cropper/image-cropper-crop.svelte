<script lang="ts">
  import type { WithoutChildren } from "bits-ui";
  import { Crop } from "lucide-svelte";
  import { type ButtonProps, Button } from "$lib/components/ui/button";
  import { useImageCropperCrop } from "./image-cropper.svelte.js";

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
