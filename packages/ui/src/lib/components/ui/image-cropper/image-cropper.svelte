<script lang="ts">
  import type { ImageCropperRootProps } from "#lib/components/ui/image-cropper/types.js";
  import { useId } from "bits-ui";
  import { onDestroy } from "svelte";
  import { box } from "svelte-toolbelt";
  import { useImageCropperRoot } from "#lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  let {
    id = useId(),
    src = $bindable(""),
    maxOutputSize,
    onCropped = () => {},
    children,
    ...rest
  }: ImageCropperRootProps = $props();

  const rootState = useImageCropperRoot({
    id: box.with(() => id),
    src: box.with(
      () => src,
      (v) => (src = v),
    ),
    maxOutputSize: box.with(() => maxOutputSize),
    onCropped: (blob) => onCropped(blob),
  });

  onDestroy(() => rootState.dispose());

  export const upload = (file: File) => rootState.onUpload(file);
</script>

{@render children?.()}
<input
  {...rest}
  onchange={(e) => {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    rootState.onUpload(file);
    // reset so that we can reupload the same file
    (e.target! as HTMLInputElement).value = "";
  }}
  type="file"
  accept="image/*"
  {id}
  style="display: none;"
>
