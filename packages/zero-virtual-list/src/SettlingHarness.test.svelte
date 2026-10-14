<script lang="ts">
  import type { ListDir } from "./props";
  import { provideListSettling } from "./listSettling";
  import Harness from "./ZeroVirtualList.test.svelte";

  interface Props {
    settling: () => boolean;
    scroller: HTMLElement;
    listDir?: ListDir;
  }

  const { settling, scroller, listDir }: Props = $props();

  provideListSettling(() => settling());
</script>

<Harness {scroller} {listDir} />
