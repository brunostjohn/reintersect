<script lang="ts">
  import type { ImageCropperDialogProps } from "#lib/components/ui/image-cropper/types.js";
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import { useImageCropperDialog } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";
  import { cn } from "#lib/utils.js";

  const { children, class: className, ...rest }: ImageCropperDialogProps = $props();

  const dialogState = useImageCropperDialog();
</script>

<Dialog.Root bind:open={dialogState.rootState.open}>
  <Dialog.Content
    {...rest}
    hideClose
    class={cn(
      "min-h-96 max-w-full rounded-none border-x-0 sm:max-w-lg sm:rounded-lg sm:border-x",
      className
    )}
  >
    <div class="flex flex-col gap-4">{@render children?.()}</div>
  </Dialog.Content>
</Dialog.Root>
