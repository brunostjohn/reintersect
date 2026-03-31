<script lang="ts">
  import type { WithChildren } from "bits-ui";
  import { useImageCropperTrigger } from "$lib/components/ui/image-cropper/image-cropper-hooks.svelte.js";

  const { children }: WithChildren = $props();

  const triggerState = useImageCropperTrigger();
</script>

<label for={triggerState.rootState.id} class="hover:cursor-pointer"> {@render children?.()} </label>
