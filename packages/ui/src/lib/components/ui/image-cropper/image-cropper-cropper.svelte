<script lang="ts">
  import type { CropperProps } from "svelte-easy-crop";
  import Cropper from "svelte-easy-crop";
  import { useImageCropperCropper } from "$lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  const {
    cropShape = "round",
    aspect = 1,
    showGrid = false,
    ...rest
  }: Omit<Partial<CropperProps>, "oncropcomplete" | "image"> = $props();

  const cropperState = useImageCropperCropper();
</script>

<!-- This needs to be relative https://github.com/ValentinH/svelte-easy-crop#basic-usage -->
<div class="relative h-full w-full">
  <Cropper
    {...rest}
    {cropShape}
    {aspect}
    {showGrid}
    image={cropperState.rootState.tempUrl}
    oncropcomplete={cropperState.onCropComplete}
  />
</div>
