<script lang="ts">
  import type { WithoutChildren } from "bits-ui";
  import { Trash2 } from "lucide-svelte";
  import { type ButtonProps, Button } from "$lib/components/ui/button";
  import { useImageCropperCancel } from "./image-cropper.svelte.js";

  const {
    variant = "outline",
    size = "sm",
    ...rest
  }: Omit<WithoutChildren<ButtonProps>, "onclick"> = $props();

  const cancelState = useImageCropperCancel();
</script>

<Button {...rest} {size} {variant} onclick={cancelState.onclick}>
  <Trash2 />
  <span>Cancel</span>
</Button>
