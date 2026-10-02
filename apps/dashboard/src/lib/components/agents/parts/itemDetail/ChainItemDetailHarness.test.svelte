<script lang="ts">
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetailScope.svelte";

  interface HarnessOptions {
    partIndex: number;
    enabled: boolean;
    active: boolean;
  }

  interface Props {
    getOptions: () => HarnessOptions;
  }

  const { getOptions }: Props = $props();

  const detail = useChainItemDetail(() => getOptions());
  useChainItemDetailPrefetch(() => getOptions());

  export const part = () => detail.part;
  export const status = () => detail.status;
</script>
