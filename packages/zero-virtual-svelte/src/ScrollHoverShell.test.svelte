<script lang="ts">
  import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
  import ScrollHoverProbe from "./ScrollHoverProbe.test.svelte";
  import ZeroVirtualizerShell from "./ZeroVirtualizerShell.svelte";

  interface Row {
    id: string;
  }

  interface Props {
    loaded: boolean;
  }

  const { loaded }: Props = $props();

  const row: Row = { id: "hover-row" };
  let scrollElement = $state<HTMLElement | null>(null);
  const store = {
    get items() {
      return [{ index: 0, key: row.id, row: loaded ? row : undefined }];
    },
    get loadedRows() {
      return loaded ? [row] : [];
    },
    get scrollElement() {
      return scrollElement;
    },
    rowAt: () => (loaded ? row : undefined),
    spaceBefore: 0,
    spaceAfter: 0,
    complete: true,
    rowsEmpty: false,
    permalinkNotFound: false,
    permalinkAnchorID: null,
    error: undefined,
    atEnd: true,
  } as unknown as ZeroVirtualizerStore<unknown, Row, Row>;
</script>

<ZeroVirtualizerShell
  {store}
  estimateSize={() => 40}
  bind:containerElement={scrollElement}
  getPageQuery={() => ({ query: null as never })}
  getSingleQuery={() => ({ query: null as never })}
  getRowKey={(loadedRow) => loadedRow.id}
  loaderDelayMs={0}
  listContextParams={null}
  toStartRow={(loadedRow) => loadedRow}
>
  <ScrollHoverProbe />

  {#snippet placeholder()}
    <div data-testid="hover-placeholder"></div>
  {/snippet}
</ZeroVirtualizerShell>
