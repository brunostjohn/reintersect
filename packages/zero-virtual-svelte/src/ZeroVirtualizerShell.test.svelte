<script lang="ts">
  import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
  import ZeroVirtualizerShell from "./ZeroVirtualizerShell.svelte";

  interface Row {
    id: string;
  }

  interface Props {
    store: ZeroVirtualizerStore<unknown, Row, Row>;
    loaderDelayMs?: number;
    permalinkID?: string | null;
  }

  const { store, loaderDelayMs = 800, permalinkID }: Props = $props();
</script>

<ZeroVirtualizerShell
  {store}
  {loaderDelayMs}
  {permalinkID}
  estimateSize={() => 40}
  getPageQuery={() => ({ query: null as never })}
  getSingleQuery={() => ({ query: null as never })}
  toStartRow={(row) => row}
  getRowKey={(row) => row.id}
  listContextParams={null}
>
  {#snippet children(item)}
    <div data-testid="row-{item.id}">{item.id}</div>
  {/snippet}

  {#snippet skeleton()}
    <div data-testid="skeleton"></div>
  {/snippet}

  {#snippet empty()}
    <div data-testid="empty"></div>
  {/snippet}

  {#snippet permalinkNotFound()}
    <div data-testid="permalink-not-found"></div>
  {/snippet}

  {#snippet error(details)}
    <div data-testid="error">{details.error.message}</div>
  {/snippet}
</ZeroVirtualizerShell>
