<script lang="ts">
  import type { WithoutChildren } from "bits-ui";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import { useImageCropperCancel } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  const {
    variant = "outline",
    size = "sm",
    ...rest
  }: Omit<WithoutChildren<ButtonProps>, "onclick"> = $props();

  const cancelState = useImageCropperCancel();
</script>

<Button {...rest} {size} {variant} onclick={cancelState.onclick}>
  <Trash2 />
  <span>{m.common_actions_cancel()}</span>
</Button>
