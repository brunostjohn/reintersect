import type { QueryErrorDetails } from "@reintersect/database/zero";
import type {
  AnchoringMode,
  ObserveElementOffset,
  ObserveElementRect,
  RowKey,
  ScrollHistoryState,
} from "@reintersect/zero-virtual/core";
import type { Snippet } from "svelte";
import type { ZeroVirtualizerStore } from "./useZeroVirtualizer.svelte";
import type { GetCursorPageQuery, GetPageQuery, GetSingleQuery } from "./zero-types";

export type ListDir = "forward" | "backward";

export interface ZeroVirtualizerProps<TRow, TStartRow> {
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getCursorPageQuery?: GetCursorPageQuery<TStartRow>;
  getSingleQuery: GetSingleQuery<TRow>;
  toStartRow: (row: TRow) => TStartRow;
  getRowKey: (row: TRow) => RowKey;
  listContextParams: unknown;
  listDir?: ListDir;

  estimateSize?: (index: number) => number;
  estimateStartRowAt?: (index: number) => TStartRow | null;
  estimateRowIndex?: (row: TRow) => number | null;
  itemSize?: number;
  overscan?: number;
  minPageSize?: number;
  count?: number;

  getScrollElement?: () => HTMLElement | null;
  scrollElement?: HTMLElement | null;
  observeElementRect?: ObserveElementRect;
  observeElementOffset?: ObserveElementOffset;
  anchoring?: AnchoringMode;
  initialAnchor?: "start" | "end";
  nearEdgeFraction?: number;

  permalinkID?: string | null;
  settleTime?: number;
  onSettled?: () => void;
  historyKey?: string;
  scrollState?: ScrollHistoryState<TStartRow> | null;
  onScrollStateChange?: (state: ScrollHistoryState<TStartRow>) => void;

  virtualizer?: ZeroVirtualizerStore<unknown, TRow, TStartRow>;
  class?: string;
  loaderDelayMs?: number;

  /**
   * Neighbour params are tri-state: a loaded `TRow`, `undefined` at a proven
   * list boundary (there is no such row), or `null` when the neighbour exists
   * but is outside the loaded window. Rows must not render boundary chrome
   * (group ends, day separators, footers) for `null` — a window edge is not a
   * list edge, and edge chrome flaps row heights on every window slide.
   */
  children: Snippet<
    [
      item: TRow,
      index: number,
      previousItem: TRow | null | undefined,
      nextItem: TRow | null | undefined,
    ]
  >;
  placeholder?: Snippet<[index: number, key: RowKey]>;
  beforeItems?: Snippet;
  skeleton?: Snippet;
  loadingFirstItems?: Snippet;
  loadingMoreItems?: Snippet;
  empty?: Snippet;
  permalinkNotFound?: Snippet;
  error?: Snippet<[error: QueryErrorDetails]>;
}

export interface ZeroVirtualizerShellProps<TRow, TStartRow>
  extends ZeroVirtualizerProps<TRow, TStartRow> {
  store: ZeroVirtualizerStore<unknown, TRow, TStartRow>;
  estimateSize: (index: number) => number;
  containerElement?: HTMLElement | null;
}
