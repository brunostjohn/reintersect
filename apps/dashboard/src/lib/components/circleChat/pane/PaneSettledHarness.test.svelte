<script lang="ts">
  import { provideListSettling } from "@reintersect/zero-virtual-list";
  import { untrack } from "svelte";
  import { PaneSettled, providePaneOpening } from "./paneSettled.svelte";

  interface Motion {
    opening: boolean;
    moving: boolean;
  }

  interface Props {
    motion?: Motion;
  }

  const { motion }: Props = $props();

  const layout = untrack(() => motion);

  if (layout !== undefined) {
    providePaneOpening(() => layout.opening);
    provideListSettling(() => layout.moving);
  }

  const settled = new PaneSettled();

  export const snapshot = () => ({ settled: settled.current, sliding: settled.sliding });
</script>
