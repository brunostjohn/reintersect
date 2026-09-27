<script lang="ts">
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import StaticVideoMoment from "./StaticVideoMoment.svelte";
  import VideoMomentChip from "./VideoMomentChip.svelte";

  interface Props {
    assetId: string;
    timeMs: number;
    label: string;
    class?: string;
  }

  const props: Props = $props();

  const interactive = useRichContentInteractive();
</script>

{#if interactive.current}
  <VideoMomentChip {...props} />
{:else}
  <StaticVideoMoment {...props} />
{/if}
