import type { VirtualizerBindingOptions } from "./zero-types";
import {
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  type ResolvedScrollOptions,
  type ResolveScrollElement,
  resolveElementScrollElement,
  resolveWindowScrollElement,
  type VirtualizerResult,
  virtualizerResult,
  ZeroVirtualizer,
} from "@rocicorp/zero-virtual/core";
import { createRows } from "./create-rows.svelte";

export type CreateZeroVirtualizerOptions<TListContextParams, TRow, TStartRow> =
  VirtualizerBindingOptions<TListContextParams, TRow, TStartRow>;

export type CreateZeroVirtualizerResult<TRow> = VirtualizerResult<TRow>;

export interface ZeroVirtualizerStore<TRow> {
  readonly current: CreateZeroVirtualizerResult<TRow>;
}

function createZeroVirtualizerImpl<TListContextParams, TRow, TStartRow>(
  options: () => CreateZeroVirtualizerOptions<TListContextParams, TRow, TStartRow> &
    ResolvedScrollOptions,
  resolveScrollElement: ResolveScrollElement,
): ZeroVirtualizerStore<TRow> {
  const core = new ZeroVirtualizer<TListContextParams, TRow, TStartRow>(
    options(),
    resolveScrollElement,
  );

  let version = $state(0);
  const unsubscribe = core.subscribe(() => {
    version += 1;
  });
  $effect(() => () => {
    unsubscribe();
    core.detach();
  });

  const stagedOptions = $derived.by(() => {
    const opts = options();
    core.setOptions(opts);
    return opts;
  });

  const inputs = $derived.by(() => {
    void stagedOptions;
    void version;
    return core.getQueryInputs();
  });

  const rows = createRows<TRow, TStartRow>({
    inputs: () => inputs,
    getPageQuery: () => options().getPageQuery,
    getSingleQuery: () => options().getSingleQuery,
    toStartRow: () => options().toStartRow,
  });

  const stagedRows = $derived.by(() => {
    const rowsSnapshot = rows.current;
    core.setRows(rowsSnapshot);
    return rowsSnapshot;
  });

  const snapshot = $derived.by(() => {
    void stagedOptions;
    void stagedRows;
    void version;
    return core.getSnapshot();
  });

  $effect(() => {
    void version;
    void stagedRows;
    const opts = stagedOptions;
    core.attach(opts.getScrollElement());
    core.afterDOMUpdate();
  });

  const getScrollElement = $derived(options().getScrollElement);
  const observeRect = $derived(options().observeElementRect);
  const observeOffset = $derived(options().observeElementOffset);
  const resultOptions = $derived.by(() => ({
    getScrollElement,
    observeElementRect: observeRect,
    observeElementOffset: observeOffset,
  }));

  const result = $derived.by(() =>
    virtualizerResult(snapshot, resultOptions, resolveScrollElement),
  );

  return {
    get current(): CreateZeroVirtualizerResult<TRow> {
      return result;
    },
  };
}

export function createZeroVirtualizer<TListContextParams, TRow, TStartRow>(
  options: () => CreateZeroVirtualizerOptions<TListContextParams, TRow, TStartRow>,
): ZeroVirtualizerStore<TRow> {
  return createZeroVirtualizerImpl(() => {
    const o = options();
    return {
      ...o,
      observeElementRect: o.observeElementRect ?? observeElementRect,
      observeElementOffset: o.observeElementOffset ?? observeElementOffset,
    };
  }, resolveElementScrollElement);
}

export function createZeroWindowVirtualizer<TListContextParams, TRow, TStartRow>(
  options: () => CreateZeroVirtualizerOptions<TListContextParams, TRow, TStartRow>,
): ZeroVirtualizerStore<TRow> {
  return createZeroVirtualizerImpl(() => {
    const o = options();
    return {
      ...o,
      observeElementRect: o.observeElementRect ?? observeWindowRect,
      observeElementOffset: o.observeElementOffset ?? observeWindowOffset,
    };
  }, resolveWindowScrollElement);
}
