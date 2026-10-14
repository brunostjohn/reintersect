import type { Range, RunesVirtualizerOptions } from "@reintersect/virtual-svelte";
import type { CompositeRows } from "./composite.svelte";
import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { InitialAnchor } from "./props";
import type { RowKey } from "./types";
import { defaultRangeExtractor } from "@reintersect/virtual-svelte";
import { syntheticKeyOf } from "./types";

export interface EdgeInsets {
  top: number;
  bottom: number;
}

export interface RowEstimateOptions<TRow> {
  rows: Pick<CompositeRows<TRow>, "at">;
  itemSize: number;
  estimateRowSize?: ((row: TRow) => number) | undefined;
}

export interface ListGeometryInputs<TRow> extends RowEstimateOptions<TRow> {
  rows: CompositeRows<TRow>;
  viewport: EffectiveViewport;
  getScrollElement: () => HTMLElement | null;
  overscan: () => number | undefined;
  initialAnchor: InitialAnchor | undefined;
  edgeInsets: () => EdgeInsets;
  stationaryReader?: () => boolean;
  pinnedRowKeys?: () => ReadonlyArray<RowKey> | undefined;
}

export const DEFAULT_OVERSCAN = 5;

interface KeyMemo {
  runRows: readonly unknown[];
  tailSignature: string;
  tailIndices: readonly number[];
  keyAt: (index: number) => RowKey;
}

interface PinMemo {
  indexes: readonly number[];
  rangeExtractor: (range: Range) => number[];
}

const withPinnedIndexes = (indexes: readonly number[]) => (range: Range) => {
  const start = Math.max(range.startIndex - range.overscan, 0);
  const end = Math.min(range.endIndex + range.overscan, range.count - 1);
  const before = indexes.filter((index) => index < start);
  const after = indexes.filter((index) => index > end && index < range.count);
  const base = defaultRangeExtractor(range);
  return before.length === 0 && after.length === 0 ? base : [...before, ...base, ...after];
};

export const createRowEstimate = <TRow>({
  rows,
  itemSize,
  estimateRowSize,
}: RowEstimateOptions<TRow>) => {
  if (estimateRowSize === undefined) return () => itemSize;

  return (index: number) => {
    const row = rows.at(index);
    return row === undefined ? itemSize : estimateRowSize(row);
  };
};

export const createOptionsThunk = <TRow>(inputs: ListGeometryInputs<TRow>) => {
  const state: { keyMemo: KeyMemo | null; pinMemo: PinMemo | null } = {
    keyMemo: null,
    pinMemo: null,
  };
  const pinnedRangeExtractor = (keys: ReadonlyArray<RowKey> | undefined) => {
    if (keys === undefined || keys.length === 0) return undefined;

    const loaded = keys.flatMap((key) => {
      const index = inputs.rows.indexOfKey(key);
      return index === undefined ? [] : [index];
    });
    if (loaded.length === 0) return undefined;

    const indexes = [...new Set(loaded)].sort((a, b) => a - b);
    const previous = state.pinMemo;
    if (
      previous !== null &&
      previous.indexes.length === indexes.length &&
      previous.indexes.every((index, at) => index === indexes[at])
    ) {
      return previous.rangeExtractor;
    }

    state.pinMemo = { indexes, rangeExtractor: withPinnedIndexes(indexes) };
    return state.pinMemo.rangeExtractor;
  };
  const estimateSize = createRowEstimate(inputs);
  const estimatedContent = (count: number) =>
    inputs.estimateRowSize === undefined
      ? count * inputs.itemSize
      : Array.from({ length: count }, (_, index) => estimateSize(index)).reduce(
          (total, size) => total + size,
          0,
        );
  const endAnchored = inputs.initialAnchor === "end";

  return (): RunesVirtualizerOptions<HTMLElement, HTMLElement> | null => {
    const { rows } = inputs;
    const count = rows.length;
    if (count === 0) return null;

    const { runRows, tailSignature, tailIndices } = rows;
    if (
      state.keyMemo === null ||
      state.keyMemo.runRows !== runRows ||
      state.keyMemo.tailSignature !== tailSignature ||
      state.keyMemo.tailIndices !== tailIndices
    ) {
      state.keyMemo = {
        runRows,
        tailSignature,
        tailIndices,
        keyAt: (index: number) => rows.keyAt(index) ?? syntheticKeyOf(index),
      };
    }

    const { scrollMargin, scrollPaddingStart, scrollPaddingEnd } = inputs.viewport;
    const { top: paddingStart, bottom: paddingEnd } = inputs.edgeInsets();
    const overscan = inputs.overscan() ?? DEFAULT_OVERSCAN;
    const stationaryReader = inputs.stationaryReader?.() ?? false;
    const rangeExtractor = pinnedRangeExtractor(inputs.pinnedRowKeys?.());
    return {
      count,
      getScrollElement: inputs.getScrollElement,
      estimateSize,
      getItemKey: state.keyMemo.keyAt,
      indexAttribute: "data-vrow-index",
      scrollMargin,
      scrollPaddingStart,
      scrollPaddingEnd,
      paddingStart,
      paddingEnd,
      overscan,
      stationaryReader,
      ...(rangeExtractor === undefined ? {} : { rangeExtractor }),
      ...(endAnchored
        ? {
            initialOffset: () =>
              Math.max(
                0,
                scrollMargin +
                  paddingStart +
                  estimatedContent(count) +
                  paddingEnd -
                  inputs.viewport.height,
              ),
          }
        : {}),
    };
  };
};
