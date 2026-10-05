import type { GetPageQuery, GetSingleQuery, ListDir } from "./props";
import type { RowRun } from "./run.svelte";

export type RowKey = string | number;

export const syntheticKeyOf = (index: number) => `s:${index}`;

export interface RowSpan {
  startIndex: number;
  endIndex: number;
  start: number;
  end: number;
  size: number;
}

export interface ListViewport {
  top: number;
  bottom: number;
  offset: number;
  maxOffset: number;
}

export interface ReaderScrollPosition {
  from: number;
  to: number;
}

export interface RowLandingOptions {
  ensureVisible?: boolean;
  smoothFollow?: boolean;
}

export interface NavigationOptions<TRow, TStartRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  toStartRow: (row: TRow) => TStartRow;
  getSingleQuery: () => GetSingleQuery<TRow>;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  listDir: () => ListDir;
  pageSize: () => number;
  getScrollElement: () => HTMLElement | null;
  land: (key: RowKey, options: RowLandingOptions) => void;
  cancelLanding: () => void;
  landEnd: () => void;
}

export interface NavigationOffsetOptions {
  rowStart: number;
  rowHeight: number;
  viewportHeight: number;
  scrollHeight: number;
  insetTop: number;
  insetBottom: number;
}

export interface EnsureVisibleOffsetOptions extends NavigationOffsetOptions {
  scrollOffset: number;
}

export interface NavigateTargetOptions<TStartRow> {
  key: RowKey;
  start?: TStartRow;
  ensureVisible?: boolean;
  follow?: boolean;
}
