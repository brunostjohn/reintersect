import type { GetPageQuery, GetSingleQuery, ListDir } from "./props";
import type { RowRun } from "./run.svelte";

export type RowKey = string | number;

export const syntheticKeyOf = (index: number) => `s:${index}`;

export interface NavigationOptions<TRow, TStartRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  toStartRow: (row: TRow) => TStartRow;
  getSingleQuery: () => GetSingleQuery<TRow>;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  listDir: () => ListDir;
  pageSize: () => number;
  getScrollElement: () => HTMLElement | null;
  land: (key: RowKey) => void;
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
