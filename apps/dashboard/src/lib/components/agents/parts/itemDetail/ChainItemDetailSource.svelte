<script lang="ts">
  import type { ChainItemDetails } from "./types";
  import { onDestroy, untrack } from "svelte";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetailScope.svelte";

  interface Props {
    details: ChainItemDetails;
    partIndex: number;
    enabled: boolean;
    prefetch: boolean;
  }

  const { details, partIndex, enabled, prefetch }: Props = $props();

  const detail = useChainItemDetail(() => ({ partIndex, enabled }));

  useChainItemDetailPrefetch(() => ({ partIndex, active: prefetch }));

  onDestroy(untrack(() => details.register(partIndex, detail)));
</script>
