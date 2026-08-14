<script lang="ts" generics="TRow, TStartRow">
  import type { ZeroVirtualListProps } from "./props";
  import { canonicalJson } from "./canonicalJson";
  import ZeroVirtualListInner from "./ZeroVirtualListInner.svelte";

  let { controller = $bindable(), ...props }: ZeroVirtualListProps<TRow, TStartRow> = $props();

  const contextHash = $derived(JSON.stringify(canonicalJson(props.listContextParams ?? null)));
</script>

{#key contextHash}
  <ZeroVirtualListInner bind:controller {...props} />
{/key}
