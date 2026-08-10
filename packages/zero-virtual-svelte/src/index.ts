export type {
  Anchor,
  AnchoringMode,
  GetPageQueryOptions,
  GetSingleQueryOptions,
  ObserveElementOffset,
  ObserveElementRect,
  ResolvedScrollOptions,
  RowKey,
  RowsQueryInputs,
  RowsSnapshot,
  ScrollHistoryState,
  ScrollObserverInstance,
  ScrollRect,
  StickOptions,
  VirtualizerOptions,
  VirtualizerScrollOptions,
  VirtualizerSnapshot,
  VirtualRow,
} from "@reintersect/zero-virtual/core";
export type { ListDir, ZeroVirtualizerProps } from "./props";
export type {
  GetPageQuery,
  GetQueryReturnType,
  GetSingleQuery,
  QueryOptions,
  QueryResult,
} from "./zero-types";
export {
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  rowAttributes,
} from "@reintersect/zero-virtual/core";
export { ContentStable, useContentStable } from "./contentStable.svelte";
export { provideRowUpgrades, RowUpgrades, useRowUpgrades } from "./rowUpgrades.svelte";
export {
  provideRowVisibility,
  ROW_INTERACTIVE_EXIT_OVERSCAN,
  ROW_INTERACTIVE_OVERSCAN,
  RowVisibility,
  type RowVisibilityCallback,
  useRowVisibility,
} from "./rowVisibility.svelte";
export { useScrollHover } from "./scrollHover.svelte";
export { HistoryScrollState, useHistoryScrollState } from "./useHistoryScrollState.svelte";
export { StickToBottom, useStickToBottom } from "./useStickToBottom.svelte";
export {
  ELEMENT_SCROLL,
  type ScrollVariant,
  useZeroVirtualizer,
  useZeroWindowVirtualizer,
  WINDOW_SCROLL,
  type ZeroVirtualizerOptions,
  ZeroVirtualizerStore,
} from "./useZeroVirtualizer.svelte";
export {
  useZeroVirtualizerRows,
  ZeroVirtualizerRows,
  type ZeroVirtualizerRowsOptions,
} from "./useZeroVirtualizerRows.svelte";
export { default as ZeroVirtualizer } from "./ZeroVirtualizer.svelte";
export { default as ZeroWindowVirtualizer } from "./ZeroWindowVirtualizer.svelte";
