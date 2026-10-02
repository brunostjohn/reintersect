import type { RunesVirtualizerOptions } from "@reintersect/virtual-svelte";
import type { CompositeRows } from "./composite.svelte";
import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { InitialAnchor } from "./props";
import type { RowKey } from "./types";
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
}

export const DEFAULT_OVERSCAN = 5;

interface KeyMemo {
  runRows: readonly unknown[];
  tailSignature: string;
  tailIndices: readonly number[];
  keyAt: (index: number) => RowKey;
}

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
  const state: { keyMemo: KeyMemo | null } = { keyMemo: null };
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
