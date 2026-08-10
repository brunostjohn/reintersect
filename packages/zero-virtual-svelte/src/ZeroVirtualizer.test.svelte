<script lang="ts">
  import type { ListDir } from "./props";
  import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
  import ZeroVirtualizer from "./ZeroVirtualizer.svelte";

  interface Row {
    id: string;
  }

  interface Props {
    listDir?: ListDir;
    onPageQuery?: (options: unknown) => void;
  }

  const { listDir, onPageQuery }: Props = $props();

  let virtualizer = $state.raw<ZeroVirtualizerStore<unknown, Row, Row>>();

  export const handle = () => virtualizer;
</script>

<ZeroVirtualizer
  bind:virtualizer
  {listDir}
  listContextParams={{ list: "harness" }}
  getPageQuery={(options) => {
    onPageQuery?.(options);
    return { query: { kind: "page" } as never };
  }}
  getSingleQuery={() => ({ query: { kind: "single" } as never })}
  toStartRow={(row) => row}
  getRowKey={(row) => row.id}
  itemSize={40}
>
  {#snippet children(item)}
    <div data-testid="row-{item.id}">{item.id}</div>
  {/snippet}
</ZeroVirtualizer>
