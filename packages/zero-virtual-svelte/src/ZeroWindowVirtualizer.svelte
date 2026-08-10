<script lang="ts" generics="TRow, TStartRow">
  import type { ZeroVirtualizerProps } from "./props";
  import { useZeroWindowVirtualizer } from "./useZeroVirtualizer.svelte";
  import { createVirtualizerOptions } from "./virtualizerOptions.svelte";
  import ZeroVirtualizerShell from "./ZeroVirtualizerShell.svelte";

  let { virtualizer = $bindable(), ...props }: ZeroVirtualizerProps<TRow, TStartRow> = $props();

  let containerElement = $state<HTMLElement | null>(null);

  const resolved = createVirtualizerOptions<TRow, TStartRow>(
    () => props,
    () => containerElement,
  );

  const store = useZeroWindowVirtualizer<unknown, TRow, TStartRow>(resolved.options);

  virtualizer = store;
</script>

<ZeroVirtualizerShell
  {store}
  estimateSize={resolved.estimateSize}
  bind:containerElement
  {...props}
/>
