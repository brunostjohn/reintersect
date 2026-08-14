import type { Range, RunesVirtualizerOptions } from "@reintersect/virtual-svelte";
import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { InitialAnchor } from "./props";
import type { RowRun } from "./run.svelte";
import type { RowKey } from "./types";
import { defaultRangeExtractor } from "@reintersect/virtual-svelte";
import { syntheticKeyOf } from "./types";

export interface EdgeInsets {
  top: number;
  bottom: number;
}

export interface ListGeometryInputs<TRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  viewport: EffectiveViewport;
  getScrollElement: () => HTMLElement | null;
  itemSize: number;
  overscan: () => number | undefined;
  initialAnchor: InitialAnchor | undefined;
  pinnedIndex: () => number | null;
  edgeInsets: () => EdgeInsets;
}

export const END_FOLLOW_SLACK_PX = 80;
export const DEFAULT_OVERSCAN = 5;

const withPinnedIndex = (range: Range, pinned: number) => {
  const indexes = defaultRangeExtractor(range);
  if (indexes.includes(pinned)) return indexes;

  return [...indexes, pinned].sort((left, right) => left - right);
};

interface KeyMemo {
  rows: readonly unknown[];
  keyAt: (index: number) => RowKey;
}

export const createOptionsThunk = <TRow>(inputs: ListGeometryInputs<TRow>) => {
  const state: { keyMemo: KeyMemo | null } = { keyMemo: null };
  const estimateSize = () => inputs.itemSize;
  const endAnchored = inputs.initialAnchor === "end";

  return (): RunesVirtualizerOptions<HTMLElement, HTMLElement> | null => {
    const { rows } = inputs.run;
    if (rows.length === 0) return null;

    if (state.keyMemo === null || state.keyMemo.rows !== rows) {
      state.keyMemo = {
        rows,
        keyAt: (index: number) => {
          const row = rows[index];
          return row === undefined ? syntheticKeyOf(index) : inputs.keyOf(row);
        },
      };
    }

    const { scrollMargin, scrollPaddingStart, scrollPaddingEnd } = inputs.viewport;
    const count = rows.length;
    const pinned = inputs.pinnedIndex();
    const { top: paddingStart, bottom: paddingEnd } = inputs.edgeInsets();
    const overscan = inputs.overscan() ?? DEFAULT_OVERSCAN;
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
      ...(pinned === null
        ? {}
        : { rangeExtractor: (range: Range) => withPinnedIndex(range, pinned) }),
      ...(endAnchored
        ? {
            anchorTo: "end" as const,
            followOnAppend: true,
            scrollEndThreshold: END_FOLLOW_SLACK_PX,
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
