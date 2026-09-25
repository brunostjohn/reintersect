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

export interface ListGeometryInputs<TRow> {
  rows: CompositeRows<TRow>;
  viewport: EffectiveViewport;
  getScrollElement: () => HTMLElement | null;
  itemSize: number;
  overscan: () => number | undefined;
  initialAnchor: InitialAnchor | undefined;
  edgeInsets: () => EdgeInsets;
  stationaryReader?: () => boolean;
}

export const DEFAULT_OVERSCAN = 5;

interface KeyMemo {
  runRows: readonly unknown[];
  tailSignature: string;
  keyAt: (index: number) => RowKey;
}

export const createOptionsThunk = <TRow>(inputs: ListGeometryInputs<TRow>) => {
  const state: { keyMemo: KeyMemo | null } = { keyMemo: null };
  const estimateSize = () => inputs.itemSize;
  const endAnchored = inputs.initialAnchor === "end";

  return (): RunesVirtualizerOptions<HTMLElement, HTMLElement> | null => {
    const { rows } = inputs;
    const count = rows.length;
    if (count === 0) return null;

    const { runRows, tailSignature } = rows;
    if (
      state.keyMemo === null ||
      state.keyMemo.runRows !== runRows ||
      state.keyMemo.tailSignature !== tailSignature
    ) {
      state.keyMemo = {
        runRows,
        tailSignature,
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
                  count * inputs.itemSize +
                  paddingEnd -
                  inputs.viewport.height,
              ),
          }
        : {}),
    };
  };
};
