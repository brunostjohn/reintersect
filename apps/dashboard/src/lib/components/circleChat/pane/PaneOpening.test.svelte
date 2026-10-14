<script lang="ts">
  import type { PaneOpening as PaneOpeningRow } from "./paneRows";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import PaneOpening from "./PaneOpening.svelte";

  interface Props {
    opening: PaneOpeningRow;
    writable: boolean;
  }

  const { opening, writable }: Props = $props();
</script>

<CircleWritableStoryFrame {writable}>
  <PaneOpening {opening} />
</CircleWritableStoryFrame>
