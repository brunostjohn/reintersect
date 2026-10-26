<script lang="ts">
  import type { WarmImage } from "./types";
  import { useImageWarmup } from "./useImageWarmup.svelte";

  interface Props {
    images: readonly WarmImage[];
  }

  const { images }: Props = $props();

  useImageWarmup(() => images);
</script>
