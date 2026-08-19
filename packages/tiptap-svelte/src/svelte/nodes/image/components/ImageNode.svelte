<script lang="ts">
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveImage from "./InteractiveImage.svelte";
  import StaticImage from "./StaticImage.svelte";

  const props = $props();

  const interactive = useRichContentInteractive();

  let naturalWidth = $state<number | undefined>(undefined);
  let naturalHeight = $state<number | undefined>(undefined);

  const onNaturalSize = (width: number, height: number) => {
    naturalWidth = width;
    naturalHeight = height;
  };
</script>

{#if interactive.current}
  <InteractiveImage {...props} {naturalWidth} {naturalHeight} {onNaturalSize} />
{:else}
  <StaticImage {...props} {naturalWidth} {naturalHeight} {onNaturalSize} />
{/if}
